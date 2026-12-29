from rest_framework import serializers
from academics.models import StudentClassHistory
from tenants.mixins import is_strict_tenant_request
from .models import StudentAttendance, TeacherAttendance, AttendanceSubmission


def _resolve_active_school(context):
    request = context.get('request') if context else None
    if not request:
        return None
    user = getattr(request, 'user', None)
    if (
        user
        and getattr(user, 'is_authenticated', False)
        and getattr(user, 'school_id', None)
        and not (getattr(user, 'is_platform_admin', False) or user.is_superuser)
    ):
        return user.school
    if is_strict_tenant_request(request):
        return getattr(request, 'tenant', None)
    return None


def _student_belongs_to_class(student, school_class):
    if not student or not school_class:
        return False
    profile = getattr(student, 'student_profile', None)
    if profile and profile.current_class_id == school_class.id:
        return True
    if StudentClassHistory.objects.filter(
        student=student,
        school_class=school_class,
        academic_year=school_class.academic_year,
    ).exists():
        return True
    return False


class StudentAttendanceSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source='student.full_name', read_only=True)
    class_name = serializers.CharField(source='school_class.name', read_only=True)
    term_name = serializers.CharField(source='term.name', read_only=True)

    class Meta:
        model = StudentAttendance
        fields = '__all__'
        read_only_fields = ('id', 'school', 'is_locked')

    def validate(self, attrs):
        student = attrs.get('student', getattr(self.instance, 'student', None))
        school_class = attrs.get('school_class', getattr(self.instance, 'school_class', None))
        term = attrs.get('term', getattr(self.instance, 'term', None))

        active_school = _resolve_active_school(self.context)
        class_school_id = getattr(school_class, 'school_id', None)
        effective_school_id = getattr(active_school, 'id', None) or class_school_id

        if active_school and class_school_id and class_school_id != active_school.id:
            raise serializers.ValidationError({
                'school_class': 'Class does not belong to your school.'
            })

        if student:
            if getattr(student, 'role', None) != 'student':
                raise serializers.ValidationError({
                    'student': 'Selected user is not a student.'
                })
            if effective_school_id and getattr(student, 'school_id', None) != effective_school_id:
                raise serializers.ValidationError({
                    'student': 'Student does not belong to this school.'
                })
            if school_class and not _student_belongs_to_class(student, school_class):
                raise serializers.ValidationError({
                    'student': 'Student is not enrolled in the selected class.'
                })

        if term and effective_school_id:
            term_school_id = getattr(getattr(term, 'academic_year', None), 'school_id', None)
            if term_school_id and term_school_id != effective_school_id:
                raise serializers.ValidationError({
                    'term': 'Term does not belong to this school.'
                })

        return attrs


class TeacherAttendanceSerializer(serializers.ModelSerializer):
    teacher_name = serializers.CharField(source='teacher.full_name', read_only=True)

    class Meta:
        model = TeacherAttendance
        fields = '__all__'
        read_only_fields = ('id', 'school')

    def validate(self, attrs):
        teacher = attrs.get('teacher', getattr(self.instance, 'teacher', None))
        active_school = _resolve_active_school(self.context)

        if teacher:
            if getattr(teacher, 'role', None) != 'teacher':
                raise serializers.ValidationError({
                    'teacher': 'Selected user is not a teacher.'
                })
            if active_school and getattr(teacher, 'school_id', None) != active_school.id:
                raise serializers.ValidationError({
                    'teacher': 'Teacher does not belong to this school.'
                })

        return attrs


class AttendanceSubmissionSerializer(serializers.ModelSerializer):
    class_name = serializers.CharField(source='school_class.name', read_only=True)
    submitted_by_name = serializers.CharField(source='submitted_by.full_name', read_only=True)
    reopened_by_name = serializers.CharField(source='reopened_by.full_name', read_only=True)

    class Meta:
        model = AttendanceSubmission
        fields = '__all__'
        read_only_fields = (
            'id', 'submitted_by', 'submitted_at',
            'reopened_by', 'reopened_at', 'reopen_reason',
        )
