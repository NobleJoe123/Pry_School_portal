from rest_framework import serializers
from django.utils import timezone
from .models import (
    AcademicYear, Term, ClassLevel, SchoolClass, Subject,
    AssessmentType, Assessment, StudentScore, ReportCard,
    SchoolEvent, LessonMaterial, BehaviorNote, ExamHall, ClassHistoryAccess,
    StudentClassHistory,
)
from accounts.serializers import UserSerializer


def _compute_timeline_status(start_date, end_date):
    today = timezone.localdate()
    if not start_date:
        return 'upcoming'
    effective_end = end_date or start_date
    if today < start_date:
        return 'upcoming'
    if today > effective_end:
        return 'completed'
    return 'ongoing'


class BehaviorNoteSerializer(serializers.ModelSerializer):
    teacher_name = serializers.ReadOnlyField(source='teacher.full_name')
    student_name = serializers.ReadOnlyField(source='student.full_name')

    class Meta:
        model = BehaviorNote
        fields = '__all__'
        read_only_fields = ('id', 'teacher', 'created_at')

class AcademicYearSerializer(serializers.ModelSerializer):
    timeline_status = serializers.SerializerMethodField()

    class Meta:
        model = AcademicYear
        fields = '__all__'

    def get_timeline_status(self, obj):
        return _compute_timeline_status(obj.start_date, obj.end_date)

    def validate(self, attrs):
        start = attrs.get('start_date', getattr(self.instance, 'start_date', None))
        end = attrs.get('end_date', getattr(self.instance, 'end_date', None))
        if start and end and end <= start:
            raise serializers.ValidationError({'end_date': 'End date must be after start date.'})
        return attrs

class TermSerializer(serializers.ModelSerializer):
    academic_year_name = serializers.ReadOnlyField(source='academic_year.name')
    timeline_status = serializers.SerializerMethodField()

    class Meta:
        model = Term
        fields = '__all__'

    def get_timeline_status(self, obj):
        return _compute_timeline_status(obj.start_date, obj.end_date)

    def validate(self, attrs):
        start = attrs.get('start_date', getattr(self.instance, 'start_date', None))
        end = attrs.get('end_date', getattr(self.instance, 'end_date', None))
        year = attrs.get('academic_year', getattr(self.instance, 'academic_year', None))
        if start and end and end <= start:
            raise serializers.ValidationError({'end_date': 'Term end date must be after start date.'})
        if year and start and end:
            if start < year.start_date or end > year.end_date:
                raise serializers.ValidationError(
                    {'start_date': f'Term dates must fall within {year.name} ({year.start_date} to {year.end_date}).'}
                )
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if year and user and user.is_authenticated and getattr(user, 'school_id', None) and not (getattr(user, 'is_platform_admin', False) or user.is_superuser):
            if year.school_id != user.school_id:
                raise serializers.ValidationError({'academic_year': 'Academic year does not belong to your school.'})
        return attrs

class ClassLevelSerializer(serializers.ModelSerializer):
    class Meta:
        model = ClassLevel
        fields = '__all__'

class SchoolClassSerializer(serializers.ModelSerializer):
    level_name = serializers.SerializerMethodField()
    teacher_name = serializers.ReadOnlyField(source='teacher.full_name')
    teacher_title = serializers.SerializerMethodField()
    academic_year_name = serializers.ReadOnlyField(source='academic_year.name')

    class Meta:
        model = SchoolClass
        fields = '__all__'
        extra_kwargs = {'level': {'required': False, 'allow_null': True}}

    def get_level_name(self, obj):
        return obj.level.name if obj.level else ''

    def get_teacher_title(self, obj):
        if obj.teacher and hasattr(obj.teacher, 'teacher_profile'):
            return obj.teacher.teacher_profile.title
        return 'Mr'

class SubjectSerializer(serializers.ModelSerializer):
    level_name = serializers.SerializerMethodField()
    class_name = serializers.SerializerMethodField()

    class Meta:
        model = Subject
        fields = '__all__'
        extra_kwargs = {
            'level': {'required': False, 'allow_null': True},
            'school_class': {'required': False, 'allow_null': True},
        }

    def get_level_name(self, obj):
        return obj.level.name if obj.level else ''

    def get_class_name(self, obj):
        return obj.school_class.name if obj.school_class else ''


class ExamHallSerializer(serializers.ModelSerializer):
    class Meta:
        model = ExamHall
        fields = '__all__'
        read_only_fields = ('id', 'created_at')


class ClassHistoryAccessSerializer(serializers.ModelSerializer):
    academic_year_name = serializers.ReadOnlyField(source='academic_year.name')
    term_name = serializers.SerializerMethodField()
    class_name = serializers.SerializerMethodField()
    enabled_by_name = serializers.SerializerMethodField()

    class Meta:
        model = ClassHistoryAccess
        fields = '__all__'
        read_only_fields = ('id', 'enabled_by', 'created_at')

    def get_term_name(self, obj):
        return obj.term.name if obj.term else 'All Terms'

    def get_class_name(self, obj):
        return obj.school_class.name if obj.school_class else 'All Classes (Admin Only)'

    def get_enabled_by_name(self, obj):
        return obj.enabled_by.full_name if obj.enabled_by else ''

class AssessmentTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = AssessmentType
        fields = '__all__'

    def validate_max_score(self, value):
        if value is None or value <= 0:
            raise serializers.ValidationError('Maximum score must be greater than zero.')
        return value

    def validate_weight(self, value):
        from decimal import Decimal
        if value is None or value <= Decimal('0') or value > Decimal('100'):
            raise serializers.ValidationError('Weight must be greater than 0 and at most 100.')
        return value

    def validate(self, attrs):
        from decimal import Decimal
        from django.db.models import Sum

        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        is_platform = bool(
            user and user.is_authenticated and (getattr(user, 'is_platform_admin', False) or user.is_superuser)
        )
        school = attrs.get('school', getattr(self.instance, 'school', None))
        if user and user.is_authenticated and getattr(user, 'school_id', None) and not is_platform:
            if school and school.id != user.school_id:
                raise serializers.ValidationError({'school': 'Cannot configure assessment types for another school.'})
            school = user.school
        elif school is None and request is not None:
            school = getattr(request, 'tenant', None)

        weight = attrs.get('weight', getattr(self.instance, 'weight', None))
        if weight is not None:
            existing_qs = AssessmentType.objects.all()
            if school is not None:
                existing_qs = existing_qs.filter(school=school)
            else:
                existing_qs = existing_qs.filter(school__isnull=True)
            if self.instance is not None:
                existing_qs = existing_qs.exclude(pk=self.instance.pk)
            existing_total = existing_qs.aggregate(total=Sum('weight'))['total'] or Decimal('0')
            if existing_total + weight > Decimal('100'):
                raise serializers.ValidationError({
                    'weight': (
                        f'Total configured assessment weight ({existing_total + weight}%) '
                        f'cannot exceed 100% (currently {existing_total}% configured).'
                    )
                })
        return attrs

class AssessmentSerializer(serializers.ModelSerializer):
    type_name = serializers.ReadOnlyField(source='assessment_type.name')
    class_name = serializers.ReadOnlyField(source='school_class.name')
    subject_name = serializers.ReadOnlyField(source='subject.name')
    term_name = serializers.ReadOnlyField(source='term.name')

    class Meta:
        model = Assessment
        fields = '__all__'

    def validate(self, attrs):
        from decimal import Decimal
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        school_class = attrs.get('school_class', getattr(self.instance, 'school_class', None))
        subject = attrs.get('subject', getattr(self.instance, 'subject', None))
        term = attrs.get('term', getattr(self.instance, 'term', None))
        assessment_type = attrs.get('assessment_type', getattr(self.instance, 'assessment_type', None))
        expected_school_id = getattr(school_class, 'school_id', None)
        if user and user.is_authenticated and getattr(user, 'school_id', None) and not (getattr(user, 'is_platform_admin', False) or user.is_superuser):
            expected_school_id = user.school_id
            if school_class and school_class.school_id != expected_school_id:
                raise serializers.ValidationError({'school_class': 'Class does not belong to your school.'})
        if expected_school_id is not None:
            if subject and subject.school_id != expected_school_id:
                raise serializers.ValidationError({'subject': 'Subject does not belong to the same school.'})
            if term and term.academic_year and term.academic_year.school_id != expected_school_id:
                raise serializers.ValidationError({'term': 'Term does not belong to the same school.'})
            if assessment_type and assessment_type.school_id is not None and assessment_type.school_id != expected_school_id:
                raise serializers.ValidationError({'assessment_type': 'Assessment type does not belong to the same school.'})

        # Academic context checks: term must match class's academic year
        if school_class and term and school_class.academic_year_id != term.academic_year_id:
            raise serializers.ValidationError({'term': 'Term does not belong to the class academic year.'})

        # Subject must match class or class level when scoped
        if school_class and subject:
            if subject.school_class_id and subject.school_class_id != school_class.id:
                raise serializers.ValidationError({'subject': 'Subject is not assigned to this class.'})
            if subject.level_id and school_class.level_id and subject.level_id != school_class.level_id:
                raise serializers.ValidationError({'subject': 'Subject does not belong to this class level.'})

        # AssessmentType must have valid bounds
        if assessment_type:
            if assessment_type.max_score is None or assessment_type.max_score <= 0:
                raise serializers.ValidationError({'assessment_type': 'Assessment type has an invalid maximum score.'})
            if assessment_type.weight is None or assessment_type.weight <= Decimal('0') or assessment_type.weight > Decimal('100'):
                raise serializers.ValidationError({'assessment_type': 'Assessment type has an invalid weight.'})

        return attrs

class AssessmentNestedSerializer(serializers.ModelSerializer):
    assessment_type = AssessmentTypeSerializer(read_only=True)
    subject = SubjectSerializer(read_only=True)
    term = TermSerializer(read_only=True)

    class Meta:
        model = Assessment
        fields = ['id', 'name', 'assessment_type', 'subject', 'term']

class StudentScoreSerializer(serializers.ModelSerializer):
    student_name = serializers.ReadOnlyField(source='student.full_name')
    assessment_name = serializers.ReadOnlyField(source='assessment.name')

    class Meta:
        model = StudentScore
        fields = '__all__'

    def validate(self, attrs):
        from decimal import Decimal

        student = attrs.get('student', getattr(self.instance, 'student', None))
        assessment = attrs.get('assessment', getattr(self.instance, 'assessment', None))
        score_obtained = attrs.get('score_obtained', getattr(self.instance, 'score_obtained', None))

        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        is_platform = bool(
            user and user.is_authenticated and (getattr(user, 'is_platform_admin', False) or user.is_superuser)
        )

        # 1. Tenant isolation check on assessment and student
        expected_school_id = getattr(getattr(assessment, 'school_class', None), 'school_id', None)
        if user and user.is_authenticated and getattr(user, 'school_id', None) and not is_platform:
            expected_school_id = user.school_id
            if assessment and assessment.school_class.school_id != expected_school_id:
                raise serializers.ValidationError({'assessment': 'Assessment does not belong to your school.'})

        if student:
            if getattr(student, 'role', None) != 'student':
                raise serializers.ValidationError({'student': 'Selected user is not a student.'})
            if expected_school_id is not None and getattr(student, 'school_id', None) != expected_school_id:
                raise serializers.ValidationError({'student': 'Student does not belong to this school.'})

        # 2. Student must belong to the assessment's class (current or historical for that year)
        if student and assessment:
            from academics.services import student_belongs_to_class
            if not student_belongs_to_class(student, assessment.school_class):
                raise serializers.ValidationError({
                    'student': 'Student is not enrolled in the class for this assessment.'
                })
            if assessment.term_id and assessment.school_class.academic_year_id != assessment.term.academic_year_id:
                raise serializers.ValidationError({
                    'assessment': 'Assessment term does not match the class academic year.'
                })

        # 3. Mathematical score bounds against assessment max_score
        if score_obtained is not None:
            if score_obtained < Decimal('0'):
                raise serializers.ValidationError({'score_obtained': 'Score cannot be negative.'})
            if assessment and assessment.assessment_type_id:
                max_score = assessment.assessment_type.max_score
                if max_score is None or max_score <= 0:
                    raise serializers.ValidationError({'assessment': 'Assessment has an invalid maximum score.'})
                if score_obtained > Decimal(str(max_score)):
                    raise serializers.ValidationError({
                        'score_obtained': f'Score cannot exceed the assessment maximum score of {max_score}.'
                    })

        return attrs

    def to_representation(self, instance):
        rep = super().to_representation(instance)
        rep['assessment'] = AssessmentNestedSerializer(instance.assessment).data
        return rep


class ReportCardSerializer(serializers.ModelSerializer):
    student_name = serializers.ReadOnlyField(source='student.full_name')
    student_admission = serializers.ReadOnlyField(source='student.student_profile.admission_number')
    term_name = serializers.ReadOnlyField(source='term.name')
    academic_year_name = serializers.ReadOnlyField(source='term.academic_year.name')
    class_name = serializers.SerializerMethodField()
    class_size = serializers.SerializerMethodField()
    class_position = serializers.SerializerMethodField()
    calculated_results = serializers.SerializerMethodField()

    class Meta:
        model = ReportCard
        fields = '__all__'

    def get_class_name(self, obj):
        from academics.services import resolve_student_class_for_term
        cls = resolve_student_class_for_term(obj.student, obj.term)
        return cls.name if cls else None

    def get_class_size(self, obj):
        from academics.services import resolve_student_class_for_term, get_class_student_ids_for_term
        cls = resolve_student_class_for_term(obj.student, obj.term)
        if cls:
            return len(get_class_student_ids_for_term(cls, obj.term))
        return 0

    def get_class_position(self, obj):
        from academics.services import resolve_student_class_for_term, calculate_class_rankings
        cls = resolve_student_class_for_term(obj.student, obj.term)
        if not cls:
            return 0
        rankings = calculate_class_rankings(cls, obj.term)
        entry = rankings.get(obj.student_id)
        return entry['position'] if entry else 0

    def get_calculated_results(self, obj):
        from academics.services import validate_and_calculate_report_card
        try:
            return validate_and_calculate_report_card(obj.student, obj.term)
        except serializers.ValidationError:
            return None

    def validate(self, attrs):
        if self.instance and self.instance.is_published:
            raise serializers.ValidationError({
                'is_published': 'Published report cards are locked. Reopen the report card explicitly with a reason before modifying.'
            })

        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        is_platform = bool(
            user and user.is_authenticated and (getattr(user, 'is_platform_admin', False) or user.is_superuser)
        )

        # Tenant check on student & term
        student = attrs.get('student', getattr(self.instance, 'student', None))
        term = attrs.get('term', getattr(self.instance, 'term', None))
        if user and user.is_authenticated and getattr(user, 'school_id', None) and not is_platform:
            if student and getattr(student, 'school_id', None) != user.school_id:
                raise serializers.ValidationError({'student': 'Student does not belong to your school.'})
            if term and term.academic_year and term.academic_year.school_id != user.school_id:
                raise serializers.ValidationError({'term': 'Term does not belong to your school.'})

        if user and user.is_authenticated:
            can_publish = (
                user.has_school_permission('reports.publish')
                if hasattr(user, 'has_school_permission')
                else (getattr(user, 'role', None) == 'admin' or user.is_staff)
            )
            if not can_publish:
                if self.instance:
                    if 'admin_remarks' in attrs and attrs['admin_remarks'] != self.instance.admin_remarks:
                        raise serializers.ValidationError({'admin_remarks': 'Teachers cannot modify admin remarks.'})
                    if 'is_published' in attrs and attrs['is_published'] != self.instance.is_published:
                        raise serializers.ValidationError({'is_published': 'Teachers cannot change the publication status.'})
                else:
                    if attrs.get('admin_remarks') is not None:
                        raise serializers.ValidationError({'admin_remarks': 'Teachers cannot create admin remarks.'})
                    if attrs.get('is_published', False) is not False:
                        raise serializers.ValidationError({'is_published': 'Teachers cannot publish report cards.'})
        return attrs


class StudentClassHistorySerializer(serializers.ModelSerializer):
    student_name = serializers.ReadOnlyField(source='student.full_name')
    admission_number = serializers.ReadOnlyField(source='student.student_profile.admission_number')
    class_name = serializers.ReadOnlyField(source='school_class.name')
    academic_year_name = serializers.ReadOnlyField(source='academic_year.name')

    class Meta:
        model = StudentClassHistory
        fields = [
            'id', 'school', 'student', 'student_name', 'admission_number',
            'school_class', 'class_name', 'academic_year', 'academic_year_name',
            'status', 'recorded_at', 'updated_at',
        ]
        read_only_fields = fields


class SchoolEventSerializer(serializers.ModelSerializer):
    term_name = serializers.ReadOnlyField(source='term.name')
    academic_year_name = serializers.ReadOnlyField(source='term.academic_year.name')
    timeline_status = serializers.SerializerMethodField()

    class Meta:
        model = SchoolEvent
        fields = '__all__'

    def get_timeline_status(self, obj):
        return _compute_timeline_status(obj.date, obj.date)

    def validate(self, attrs):
        start_time = attrs.get('start_time', getattr(self.instance, 'start_time', None))
        end_time = attrs.get('end_time', getattr(self.instance, 'end_time', None))
        if start_time and end_time and end_time < start_time:
            raise serializers.ValidationError({'end_time': 'Event end time cannot be earlier than start time.'})
        term = attrs.get('term', getattr(self.instance, 'term', None))
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if term and user and user.is_authenticated and getattr(user, 'school_id', None) and not (getattr(user, 'is_platform_admin', False) or user.is_superuser):
            if term.academic_year and term.academic_year.school_id != user.school_id:
                raise serializers.ValidationError({'term': 'Term does not belong to your school.'})
        return attrs


class LessonMaterialSerializer(serializers.ModelSerializer):
    teacher_name      = serializers.ReadOnlyField(source='teacher.full_name')
    class_name        = serializers.ReadOnlyField(source='school_class.name')
    subject_name      = serializers.ReadOnlyField(source='subject.name')
    term_name         = serializers.ReadOnlyField(source='term.name')
    academic_year_name= serializers.ReadOnlyField(source='term.academic_year.name')
    file_url          = serializers.SerializerMethodField()
    file_size         = serializers.SerializerMethodField()

    class Meta:
        model  = LessonMaterial
        fields = [
            'id', 'teacher', 'teacher_name',
            'school_class', 'class_name',
            'subject', 'subject_name',
            'term', 'term_name', 'academic_year_name',
            'week', 'topic', 'objectives', 'activities', 'evaluation',
            'file', 'file_url', 'file_size',
            'status', 'created_at', 'updated_at',
        ]
        read_only_fields = ['teacher', 'created_at', 'updated_at']

    def get_file_url(self, obj):
        if obj.file:
            try:
                return obj.file.url
            except Exception:
                return None
        return None

    def validate_file(self, value):
        if not value:
            return value
        from portal.media import validate_lesson_material_upload
        request = self.context.get('request')
        school = None
        if request:
            user = getattr(request, 'user', None)
            if user and getattr(user, 'is_authenticated', False) and getattr(user, 'school', None):
                school = user.school
            else:
                school = getattr(request, 'tenant', None)
        slug = getattr(school, 'slug', None)
        return validate_lesson_material_upload(value, field_name='file', school_slug=slug)

    def get_file_size(self, obj):
        if obj.file:
            try:
                size = obj.file.size
                if size < 1024:
                    return f"{size} B"
                elif size < 1024 * 1024:
                    return f"{size / 1024:.1f} KB"
                else:
                    return f"{size / (1024 * 1024):.1f} MB"
            except Exception:
                return None
        return None

    def validate_status(self, value):
        request = self.context.get('request')
        if request and hasattr(request, 'user') and getattr(request.user, 'is_authenticated', False):
            user = request.user
            # Teachers can only set draft or submitted
            if getattr(user, 'role', None) == 'teacher' and value in ('approved', 'rejected'):
                raise serializers.ValidationError(
                    "Teachers cannot approve or reject materials."
                )
        return value
