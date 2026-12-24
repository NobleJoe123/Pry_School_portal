import logging
from decimal import Decimal
from django.db import transaction

logger = logging.getLogger(__name__)


def bill_student_for_active_term(student, term=None, actor=None):
    """
    Ensures an enrolled student is billed for all FeeTypes configured for their class level
    in the active term (or specified term), strictly scoped to the student's school.
    Dispatches notifications to the student and linked parent.
    Returns the number of new StudentFee records created.
    """
    from academics.models import Term
    from finance.models import FeeType, StudentFee
    from accounts.models import Notification

    student_school_id = getattr(student, 'school_id', None)
    term_school_id = (
        term.academic_year.school_id
        if (term is not None and term.academic_year_id)
        else None
    )

    if term is not None and student_school_id != term_school_id:
        logger.warning(
            "Cross-tenant billing blocked: student=%s (school=%s) term=%s (school=%s)",
            student.id, student_school_id, term.id, term_school_id,
        )
        return 0

    school_id = student_school_id if student_school_id is not None else term_school_id

    if term is None:
        term_qs = Term.objects.filter(is_current=True)
        if school_id is not None:
            term_qs = term_qs.filter(academic_year__school_id=school_id)
        else:
            term_qs = term_qs.filter(academic_year__school__isnull=True)
        term = term_qs.first()
    if not term:
        logger.warning(f"Cannot bill student {student.id}: No active term found.")
        return 0

    profile = getattr(student, 'student_profile', None)
    if not profile or not profile.current_class or not getattr(profile.current_class, 'level', None):
        logger.info(f"Student {student.id} has no assigned class/level; skipping auto-billing.")
        return 0

    level = profile.current_class.level
    if getattr(level, 'school_id', None) != school_id:
        logger.warning(
            "Cross-tenant fee level blocked: student=%s (school=%s) level=%s (school=%s)",
            student.id, school_id, level.id, getattr(level, 'school_id', None),
        )
        return 0

    fee_types = FeeType.objects.filter(level=level)
    if school_id is not None:
        fee_types = fee_types.filter(school_id=school_id)
    else:
        fee_types = fee_types.filter(school__isnull=True)
    if not fee_types.exists():
        logger.info(f"No fee types configured for class level {level.name}; skipping.")
        return 0

    created_count = 0
    notifications = []
    parent = getattr(profile, 'parent', None)

    with transaction.atomic():
        for ft in fee_types:
            sf, created = StudentFee.objects.get_or_create(
                student=student,
                fee_type=ft,
                term=term,
                defaults={
                    'school_id': school_id,
                    'status': 'outstanding',
                    'amount_paid': Decimal('0.00'),
                }
            )
            if created:
                created_count += 1
                if parent and getattr(parent, 'school_id', None) == school_id:
                    notifications.append(
                        Notification(
                            school_id=school_id,
                            sender=actor,
                            recipient=parent,
                            title=f"Tuition Invoice: {student.first_name}",
                            message=f"School fees for {term.name} ({ft.name} - ₦{ft.amount:,.2f}) have been billed for your child, {student.full_name}.",
                            category='finance',
                            audience='selected'
                        )
                    )
                notifications.append(
                    Notification(
                        school_id=school_id,
                        sender=actor,
                        recipient=student,
                        title=f"New Fee: {ft.name}",
                        message=f"A new fee of ₦{ft.amount:,.2f} for {ft.name} has been assigned for {term.name}.",
                        category='finance',
                        audience='selected'
                    )
                )

        if notifications:
            Notification.objects.bulk_create(notifications)

    return created_count


def bill_enrolled_students_for_term(term, actor=None):
    """
    Auto-generate school fees for all active enrolled students belonging to the
    term's school. Dispatches notifications to parents and returns count of created fees.
    """
    from accounts.models import User

    school_id = term.academic_year.school_id if (term and term.academic_year_id) else None
    active_students = User.objects.filter(
        role='student',
        is_active=True,
        student_profile__current_class__isnull=False
    ).select_related('student_profile__current_class__level', 'student_profile__parent')

    if school_id is not None:
        active_students = active_students.filter(school_id=school_id)
    else:
        active_students = active_students.filter(school__isnull=True)

    total_created = 0
    for student in active_students:
        total_created += bill_student_for_active_term(student, term=term, actor=actor)

    return total_created
