"""
Report-card weighted score calculation and publication validation service (M2-ACD-003).

Rounding policy:
  - All intermediate calculations use exact `decimal.Decimal` arithmetic.
  - Per-assessment weighted contribution: (score_obtained / Decimal(max_score)) * weight
  - Subject final score: sum of exact weighted contributions quantized to 0.01 (ROUND_HALF_UP).
  - Overall total: sum of quantized subject final scores quantized to 0.01 (ROUND_HALF_UP).
  - Overall average: (overall_total / Decimal(subject_count)) quantized to 0.01 (ROUND_HALF_UP).
"""

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from rest_framework.exceptions import ValidationError

from academics.models import Assessment, AssessmentType, StudentClassHistory, StudentScore

SCORE_QUANT = Decimal('0.01')
ROUNDING_MODE = ROUND_HALF_UP
EXACT_TOTAL_WEIGHT = Decimal('100.00')

DEFAULT_GRADING_SCALE = [
    {'grade': 'A', 'min_score': 75, 'max_score': 100, 'remark': 'Excellent', 'color': '#16a34a'},
    {'grade': 'B', 'min_score': 65, 'max_score': 74, 'remark': 'Good', 'color': '#2563eb'},
    {'grade': 'C', 'min_score': 55, 'max_score': 64, 'remark': 'Credit', 'color': '#7c3aed'},
    {'grade': 'D', 'min_score': 45, 'max_score': 54, 'remark': 'Pass', 'color': '#d97706'},
    {'grade': 'F', 'min_score': 0, 'max_score': 44, 'remark': 'Fail', 'color': '#dc2626'},
]


def validate_grading_scale(scale):
    """
    Validate a school's custom grading scale configuration:
      - Empty list `[]` is allowed (reverts to DEFAULT_GRADING_SCALE).
      - Each band requires unique non-empty `grade`, numeric `min_score` and `max_score` in [0, 100]
        with `min_score <= max_score`.
      - Bands must not overlap, must cover 0..100 without gaps > 1 point.
    Returns normalized list sorted descending by `min_score`.
    """
    if scale is None or scale == []:
        return []
    if not isinstance(scale, list):
        raise ValidationError('Grading scale must be a list of grade bands.')

    parsed = []
    seen_grades = set()
    for idx, item in enumerate(scale):
        if not isinstance(item, dict):
            raise ValidationError(f'Band #{idx + 1} must be an object.')
        grade = str(item.get('grade', '')).strip()
        if not grade or len(grade) > 10:
            raise ValidationError(f'Band #{idx + 1} must have a non-empty grade label (max 10 characters).')
        grade_key = grade.upper()
        if grade_key in seen_grades:
            raise ValidationError(f'Duplicate grade label "{grade}" in grading scale.')
        seen_grades.add(grade_key)

        try:
            min_dec = Decimal(str(item.get('min_score')))
            max_dec = Decimal(str(item.get('max_score')))
        except (InvalidOperation, TypeError, ValueError):
            raise ValidationError(f'Band "{grade}" must have numeric min_score and max_score.')

        if min_dec < Decimal('0') or max_dec > Decimal('100'):
            raise ValidationError(f'Band "{grade}" scores must be within 0 to 100.')
        if min_dec > max_dec:
            raise ValidationError(f'Band "{grade}" min_score ({min_dec}) cannot exceed max_score ({max_dec}).')

        remark = str(item.get('remark', '') or '').strip()[:80]
        color = str(item.get('color', '#64748b') or '#64748b').strip()[:32]
        parsed.append({
            'grade': grade,
            'min_dec': min_dec,
            'max_dec': max_dec,
            'min_score': int(min_dec) if min_dec == int(min_dec) else float(min_dec),
            'max_score': int(max_dec) if max_dec == int(max_dec) else float(max_dec),
            'remark': remark,
            'color': color,
        })

    # Sort ascending to verify coverage and non-overlap
    asc = sorted(parsed, key=lambda b: (b['min_dec'], b['max_dec']))
    if asc[0]['min_dec'] != Decimal('0'):
        raise ValidationError('Grading scale must start at 0.')
    if asc[-1]['max_dec'] != Decimal('100'):
        raise ValidationError('Grading scale must reach 100.')

    for prev, curr in zip(asc, asc[1:]):
        if curr['min_dec'] <= prev['max_dec']:
            raise ValidationError(
                f'Overlapping grade bands between "{prev["grade"]}" ({prev["min_dec"]}-{prev["max_dec"]}) '
                f'and "{curr["grade"]}" ({curr["min_dec"]}-{curr["max_dec"]}).'
            )
        if curr['min_dec'] - prev['max_dec'] > Decimal('1'):
            raise ValidationError(
                f'Gap detected between "{prev["grade"]}" (max {prev["max_dec"]}) '
                f'and "{curr["grade"]}" (min {curr["min_dec"]}).'
            )

    # Return descending by min_score (highest grade first)
    desc = sorted(parsed, key=lambda b: b['min_dec'], reverse=True)
    return [
        {
            'grade': b['grade'],
            'min_score': b['min_score'],
            'max_score': b['max_score'],
            'remark': b['remark'],
            'color': b['color'],
        }
        for b in desc
    ]


def get_grading_scale_for_school(school=None):
    """Return the school's configured grading scale, or DEFAULT_GRADING_SCALE."""
    if school is not None:
        from tenants.models import SchoolSettings
        school_settings = SchoolSettings.objects.filter(school_id=school.id).only('grading_scale').first()
        custom = getattr(school_settings, 'grading_scale', None) if school_settings else None
        if custom and isinstance(custom, list):
            return sorted(custom, key=lambda b: Decimal(str(b.get('min_score', 0))), reverse=True)
    return [dict(b) for b in DEFAULT_GRADING_SCALE]


def calculate_grade_for_score(score, school=None, scale=None):
    """Resolve grade/remark/color for a numeric score using pure Decimal comparison."""
    if score is None:
        return {'grade': '—', 'remark': '—', 'color': '#64748b'}
    try:
        val = Decimal(str(score))
    except (InvalidOperation, TypeError, ValueError):
        return {'grade': '—', 'remark': '—', 'color': '#64748b'}

    active_scale = scale if scale else get_grading_scale_for_school(school)
    ordered = sorted(active_scale, key=lambda b: Decimal(str(b.get('min_score', 0))), reverse=True)
    for item in ordered:
        if val >= Decimal(str(item['min_score'])):
            return item
    return ordered[-1]


def record_student_class_history(student, school_class, status='enrolled'):
    """Idempotently record/update a pupil's class membership for the class's academic year."""
    if not student or not school_class or not school_class.academic_year_id:
        return None
    school_id = school_class.school_id if school_class.school_id is not None else getattr(student, 'school_id', None)
    entry, _ = StudentClassHistory.objects.update_or_create(
        student=student,
        academic_year_id=school_class.academic_year_id,
        defaults={
            'school_id': school_id,
            'school_class': school_class,
            'status': status,
        },
    )
    return entry


def resolve_student_class_for_term(student, term):
    """
    Resolve the SchoolClass a pupil belonged to during `term`'s academic year.
    Prefers `StudentClassHistory` (immune to later promotions/graduations),
    falling back to `student_profile.current_class` when it matches the term's year.
    """
    if not student or not term or not term.academic_year_id:
        return None
    school_id = term.academic_year.school_id
    hist_qs = StudentClassHistory.objects.select_related('school_class').filter(
        student=student,
        academic_year_id=term.academic_year_id,
    )
    if school_id is not None:
        hist_qs = hist_qs.filter(school_id=school_id)
    else:
        hist_qs = hist_qs.filter(school__isnull=True)
    hist = hist_qs.first()
    if hist:
        return hist.school_class

    profile = getattr(student, 'student_profile', None)
    curr = getattr(profile, 'current_class', None) if profile else None
    if curr and curr.academic_year_id == term.academic_year_id and curr.school_id == school_id:
        return curr
    return None


def student_belongs_to_class(student, school_class):
    """
    Check whether `student` is currently enrolled in `school_class` OR has a
    `StudentClassHistory` record placing them in `school_class` for its academic year.
    """
    if not student or not school_class:
        return False
    profile = getattr(student, 'student_profile', None)
    if profile and profile.current_class_id == school_class.id:
        return True
    return StudentClassHistory.objects.filter(
        student=student,
        school_class=school_class,
        academic_year_id=school_class.academic_year_id,
        school_id=school_class.school_id,
    ).exists()


def get_class_student_ids_for_term(school_class, term):
    """
    Return all student user IDs who belonged to `school_class` during `term`'s academic year,
    strictly scoped to `school_class.school_id`. Combines historical records (including
    promoted/graduated pupils) with currently assigned active pupils in that class.
    """
    from accounts.models import StudentProfile

    if not school_class or not term:
        return []
    school_id = school_class.school_id
    hist_ids = set(
        StudentClassHistory.objects.filter(
            school_class=school_class,
            academic_year_id=term.academic_year_id,
            school_id=school_id,
        ).values_list('student_id', flat=True)
    )
    curr_ids = set(
        StudentProfile.objects.filter(
            current_class=school_class,
            status='active',
            user__school_id=school_id,
        ).values_list('user_id', flat=True)
    )
    return list(hist_ids | curr_ids)


def quantize_score(value: Decimal) -> Decimal:
    return value.quantize(SCORE_QUANT, rounding=ROUNDING_MODE)


def _get_school_assessment_types(school_id):
    qs = AssessmentType.objects.all()
    if school_id is not None:
        qs = qs.filter(school_id=school_id)
    else:
        qs = qs.filter(school__isnull=True)
    return list(qs.order_by('id'))


def validate_and_calculate_report_card(student, term):
    """
    Validate completeness, tenant/academic context, assessment-weight sum (exact 100%),
    and score bounds for a student's term report card, then return deterministic
    Decimal-weighted results.

    Raises `rest_framework.exceptions.ValidationError` with structured, actionable
    error details if any requirement is violated. Never silently normalizes weights
    or substitutes zero for missing scores.
    """
    if not student or not term:
        raise ValidationError({'error': 'Both student and term are required for report card calculation.'})

    if getattr(student, 'role', None) != 'student':
        raise ValidationError({'student': 'Target user is not a student.'})

    term_school_id = term.academic_year.school_id if term.academic_year_id else None
    student_school_id = getattr(student, 'school_id', None)
    if student_school_id != term_school_id:
        raise ValidationError({'student': 'Student does not belong to the term school.'})

    school_class = resolve_student_class_for_term(student, term)
    if not school_class:
        raise ValidationError({'student': 'Student has no assigned or historical class for this term academic year.'})
    if school_class.school_id != term_school_id:
        raise ValidationError({'student': 'Student class does not belong to the term school.'})
    if school_class.academic_year_id != term.academic_year_id:
        raise ValidationError({'term': 'Term does not belong to the student class academic year.'})

    # 1. Validate school's configured assessment types & exact 100% total weight
    assessment_types = _get_school_assessment_types(term_school_id)
    if not assessment_types:
        raise ValidationError({
            'assessment_types': 'No assessment types are configured for this school. Weights must total exactly 100% before publication.'
        })

    total_weight = Decimal('0.00')
    for at in assessment_types:
        if at.max_score is None or at.max_score <= 0:
            raise ValidationError({
                'assessment_types': f'Assessment type "{at.name}" has an invalid maximum score ({at.max_score}).'
            })
        if at.weight is None or at.weight <= Decimal('0') or at.weight > EXACT_TOTAL_WEIGHT:
            raise ValidationError({
                'assessment_types': f'Assessment type "{at.name}" has an invalid weight ({at.weight}%).'
            })
        total_weight += Decimal(str(at.weight))

    if total_weight != EXACT_TOTAL_WEIGHT:
        if total_weight < EXACT_TOTAL_WEIGHT:
            msg = f'Configured assessment weights total {total_weight}% (below 100%). Weights must total exactly 100% before publication.'
        else:
            msg = f'Configured assessment weights total {total_weight}% (above 100%). Weights must total exactly 100% before publication.'
        raise ValidationError({'assessment_weights': msg})

    # 2. Load class/term assessments scoped strictly to school_class and term
    assessments = list(
        Assessment.objects.filter(
            school_class=school_class,
            term=term,
            school_class__school_id=term_school_id,
        ).select_related('assessment_type', 'subject')
    )
    if not assessments:
        raise ValidationError({
            'assessments': 'No assessments are recorded for this pupil class and term.'
        })

    # Group assessments by subject_id -> {assessment_type_id: Assessment}
    assessments_by_subject = {}
    subjects_map = {}
    for ass in assessments:
        if ass.subject.school_id != term_school_id:
            raise ValidationError({'assessments': f'Subject "{ass.subject.name}" does not belong to this school.'})
        subjects_map[ass.subject_id] = ass.subject
        subj_bucket = assessments_by_subject.setdefault(ass.subject_id, {})
        subj_bucket[ass.assessment_type_id] = ass

    # 3. Load all scores for this student across those assessments
    assessment_ids = [ass.id for ass in assessments]
    scores_map = {
        sc.assessment_id: sc
        for sc in StudentScore.objects.filter(
            student=student,
            assessment_id__in=assessment_ids,
        ).select_related('assessment__assessment_type')
    }

    # 4. Validate completeness & bounds per subject, then compute exact Decimal weighted totals
    school_obj = term.academic_year.school if term.academic_year_id else None
    active_scale = get_grading_scale_for_school(school_obj)

    missing_items = []
    bound_errors = []
    subject_results = []
    overall_total = Decimal('0.00')

    for subject_id in sorted(assessments_by_subject.keys(), key=lambda sid: (subjects_map[sid].name or '').lower()):
        subject = subjects_map[subject_id]
        subj_assessments = assessments_by_subject[subject_id]
        subject_weighted_sum = Decimal('0')
        breakdown = []

        for at in assessment_types:
            ass = subj_assessments.get(at.id)
            if ass is None:
                missing_items.append(f'{subject.name}: missing {at.name} assessment')
                continue

            score_obj = scores_map.get(ass.id)
            if score_obj is None or score_obj.score_obtained is None:
                missing_items.append(f'{subject.name}: missing {at.name} score')
                continue

            score_dec = Decimal(str(score_obj.score_obtained))
            max_dec = Decimal(str(at.max_score))
            weight_dec = Decimal(str(at.weight))

            if score_dec < Decimal('0') or score_dec > max_dec:
                bound_errors.append(
                    f'{subject.name} ({at.name}): score {score_dec} is outside valid bounds 0..{max_dec}'
                )
                continue

            contribution = (score_dec / max_dec) * weight_dec
            subject_weighted_sum += contribution
            breakdown.append({
                'assessment_type_id': str(at.id),
                'assessment_type': at.name,
                'score_obtained': str(quantize_score(score_dec)),
                'max_score': at.max_score,
                'weight': str(quantize_score(weight_dec)),
                'weighted_score': str(quantize_score(contribution)),
            })

        subject_final = quantize_score(subject_weighted_sum)
        subject_grade = calculate_grade_for_score(subject_final, scale=active_scale)
        overall_total += subject_final
        subject_results.append({
            'subject_id': str(subject_id),
            'subject_name': subject.name,
            'final_score': str(subject_final),
            'grade': subject_grade.get('grade'),
            'remark': subject_grade.get('remark', ''),
            'color': subject_grade.get('color', '#64748b'),
            'breakdown': breakdown,
        })

    if missing_items:
        raise ValidationError({
            'missing_scores': 'Cannot publish report card with missing required assessment scores.',
            'details': missing_items,
        })

    if bound_errors:
        raise ValidationError({
            'invalid_scores': 'Cannot publish report card with out-of-bounds scores.',
            'details': bound_errors,
        })

    overall_total = quantize_score(overall_total)
    overall_average = quantize_score(overall_total / Decimal(len(subject_results)))
    overall_grade = calculate_grade_for_score(overall_average, scale=active_scale)

    return {
        'rounding_policy': 'ROUND_HALF_UP (0.01)',
        'total_weight': str(quantize_score(total_weight)),
        'subject_count': len(subject_results),
        'total_score': str(overall_total),
        'average_score': str(overall_average),
        'overall_grade': overall_grade.get('grade'),
        'overall_remark': overall_grade.get('remark', ''),
        'subjects': subject_results,
    }


def calculate_class_rankings(school_class, term):
    """
    Compute Decimal-weighted totals and standard competition ranks (1, 1, 3)
    for all active students in `school_class` for `term`, strictly school-scoped.
    Returns dict mapping `student_id -> {'total': Decimal, 'position': int}`.
    """
    from accounts.models import StudentProfile

    if not school_class or not term:
        return {}

    school_id = school_class.school_id
    student_ids = get_class_student_ids_for_term(school_class, term)
    if not student_ids:
        return {}

    scores = StudentScore.objects.filter(
        student_id__in=student_ids,
        assessment__school_class=school_class,
        assessment__term=term,
        assessment__school_class__school_id=school_id,
    ).select_related('assessment__assessment_type')

    # student_id -> subject_id -> exact Decimal weighted sum
    per_student_subject = {sid: {} for sid in student_ids}
    for sc in scores:
        at = sc.assessment.assessment_type
        if not at or not at.max_score or at.max_score <= 0:
            continue
        score_dec = Decimal(str(sc.score_obtained))
        max_dec = Decimal(str(at.max_score))
        weight_dec = Decimal(str(at.weight))
        contrib = (score_dec / max_dec) * weight_dec
        subj_map = per_student_subject[sc.student_id]
        subj_map[sc.assessment.subject_id] = subj_map.get(sc.assessment.subject_id, Decimal('0')) + contrib

    totals = {}
    for sid, subj_map in per_student_subject.items():
        total_dec = sum((quantize_score(val) for val in subj_map.values()), Decimal('0.00'))
        totals[sid] = quantize_score(total_dec)

    sorted_items = sorted(totals.items(), key=lambda pair: pair[1], reverse=True)
    rankings = {}
    last_score = None
    last_rank = 0
    for idx, (sid, total_dec) in enumerate(sorted_items, start=1):
        if last_score is None or total_dec != last_score:
            rank = idx
            last_score = total_dec
            last_rank = rank
        else:
            rank = last_rank
        rankings[sid] = {'total': total_dec, 'position': rank}

    return rankings
