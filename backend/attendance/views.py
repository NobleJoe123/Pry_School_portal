from rest_framework import viewsets, permissions, status
from rest_framework.response import Response
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from django.db import transaction
from django.utils import timezone
from accounts.permissions import IsTeacherOrAdminWrite
from tenants.mixins import TenantScopedViewSetMixin
from tenants.permissions import HasSchoolPermissionOrReadOnly
from .models import StudentAttendance, TeacherAttendance, AttendanceSubmission
from .serializers import (
    StudentAttendanceSerializer,
    TeacherAttendanceSerializer,
    AttendanceSubmissionSerializer,
    _student_belongs_to_class,
)


def _user_has_perm(user, perm_code):
    if getattr(user, 'is_platform_admin', False) or getattr(user, 'is_superuser', False):
        return True
    if hasattr(user, 'has_school_permission'):
        return user.has_school_permission(perm_code)
    return getattr(user, 'role', None) == 'admin' or getattr(user, 'is_staff', False)


class StudentAttendanceViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = StudentAttendance.objects.all()
    serializer_class = StudentAttendanceSerializer
    permission_classes = [IsTeacherOrAdminWrite]

    def _assert_can_modify_attendance(self, user, school_class, date, instance=None):
        active_school = self.get_active_school()
        if active_school and school_class and school_class.school_id != active_school.id:
            raise PermissionDenied("Class does not belong to your school.")

        can_override = _user_has_perm(user, 'attendance.reopen')
        if can_override:
            return

        if not _user_has_perm(user, 'attendance.mark'):
            raise PermissionDenied("You do not have permission to modify attendance.")

        if getattr(user, 'role', None) == 'teacher':
            if not school_class or school_class.teacher_id != user.id:
                raise PermissionDenied("You do not have permission to modify attendance for this class.")
        elif getattr(user, 'role', None) != 'admin' and not user.is_staff:
            raise PermissionDenied("You do not have permission to modify attendance for this class.")

        if instance and instance.is_locked:
            raise PermissionDenied("This attendance record is locked.")
        if AttendanceSubmission.objects.filter(school_class=school_class, date=date, is_locked=True).exists():
            raise PermissionDenied("Attendance for this class and date has already been submitted and locked.")

    def perform_create(self, serializer):
        school_class = serializer.validated_data.get('school_class')
        date = serializer.validated_data.get('date') or timezone.now().date()
        self._assert_can_modify_attendance(self.request.user, school_class, date)
        school = self.get_active_school() or getattr(school_class, 'school', None)
        if school:
            serializer.save(school=school)
        else:
            serializer.save()

    def perform_update(self, serializer):
        instance = self.get_object()
        school_class = serializer.validated_data.get('school_class', instance.school_class)
        date = serializer.validated_data.get('date', instance.date)
        self._assert_can_modify_attendance(self.request.user, school_class, date, instance=instance)
        serializer.save()

    def perform_destroy(self, instance):
        self._assert_can_modify_attendance(self.request.user, instance.school_class, instance.date, instance=instance)
        instance.delete()

    def get_queryset(self):
        user = self.request.user
        queryset = self.filter_queryset_by_tenant(StudentAttendance.objects.all())

        if user.role == 'student':
            queryset = queryset.filter(student=user)
        elif user.role == 'parent':
            queryset = queryset.filter(student__student_profile__parent=user)
        elif user.role == 'teacher':
            queryset = queryset.filter(school_class__teacher=user)

        date = self.request.query_params.get('date')
        if date:
            queryset = queryset.filter(date=date)

        school_class = self.request.query_params.get('school_class')
        if school_class:
            queryset = queryset.filter(school_class_id=school_class)

        student_param = self.request.query_params.get('student') or self.request.query_params.get('student_id')
        if student_param:
            import uuid
            from django.db.models import Q
            try:
                val = uuid.UUID(str(student_param).strip())
                queryset = queryset.filter(Q(student_id=val) | Q(student__student_profile__id=val))
            except (ValueError, AttributeError):
                queryset = queryset.filter(student_id=student_param)

        return queryset.order_by('-date', 'id')

    @action(detail=False, methods=['post'])
    def bulk_mark(self, request):
        """Bulk mark and submit attendance for a class on a specific date."""
        can_mark = _user_has_perm(request.user, 'attendance.mark') or _user_has_perm(request.user, 'attendance.reopen')
        if not can_mark or (getattr(request.user, 'role', None) not in ('admin', 'teacher') and not request.user.is_staff):
            return Response({'error': 'You do not have permission to mark attendance.'}, status=status.HTTP_403_FORBIDDEN)

        data = request.data
        class_id = data.get('school_class')
        school = self.get_active_school()
        from academics.models import SchoolClass, Term
        school_class_qs = SchoolClass.objects.filter(id=class_id)
        if school:
            school_class_qs = school_class_qs.filter(school=school)
        school_class_obj = school_class_qs.first()
        if not school_class_obj:
            return Response({'error': 'Class not found in this school.'}, status=status.HTTP_404_NOT_FOUND)

        if request.user.role == 'teacher' and not _user_has_perm(request.user, 'attendance.reopen'):
            if school_class_obj.teacher_id != request.user.id:
                return Response({'error': 'You do not have permission to mark attendance for this class.'}, status=status.HTTP_403_FORBIDDEN)

        term_id = data.get('term')
        if not term_id or term_id == 'REPLACE_WITH_CURRENT_TERM_ID':
            term_qs = Term.objects.filter(is_current=True)
            if school:
                term_qs = term_qs.filter(academic_year__school=school)
            current_term = term_qs.first()
            if not current_term:
                return Response({'error': 'No current term configured in academics.'}, status=status.HTTP_400_BAD_REQUEST)
            term_id = current_term.id
        elif school:
            if not Term.objects.filter(id=term_id, academic_year__school=school).exists():
                return Response({'error': 'Term not found in this school.'}, status=status.HTTP_404_NOT_FOUND)

        date = data.get('date', timezone.now().date())
        attendance_records = data.get('records', [])  # [{student_id, status, remarks}]
        if not isinstance(attendance_records, list) or not attendance_records:
            return Response({'error': 'At least one attendance record is required.'}, status=status.HTTP_400_BAD_REQUEST)

        valid_statuses = {choice[0] for choice in StudentAttendance.STATUS_CHOICES}
        seen_student_ids = set()
        for record in attendance_records:
            sid = str(record.get('student_id') or '').strip()
            rec_status = record.get('status')
            if not sid:
                return Response({'error': 'Each attendance record must include student_id.'}, status=status.HTTP_400_BAD_REQUEST)
            if sid in seen_student_ids:
                return Response({'error': 'Duplicate student_id found in attendance submission.'}, status=status.HTTP_400_BAD_REQUEST)
            seen_student_ids.add(sid)
            if rec_status not in valid_statuses:
                return Response(
                    {'error': f"Invalid attendance status '{rec_status}'. Allowed: {', '.join(sorted(valid_statuses))}."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        from django.contrib.auth import get_user_model
        User = get_user_model()
        student_ids = list(seen_student_ids)
        valid_students_qs = User.objects.filter(id__in=student_ids, role='student').select_related('student_profile__parent')
        effective_school_id = school.id if school else school_class_obj.school_id
        if effective_school_id:
            valid_students_qs = valid_students_qs.filter(school_id=effective_school_id)
        students_map = {str(u.id): u for u in valid_students_qs}
        if len(students_map) != len(seen_student_ids):
            return Response({'error': 'One or more students do not belong to this school.'}, status=status.HTTP_400_BAD_REQUEST)

        for sid, student_obj in students_map.items():
            if not _student_belongs_to_class(student_obj, school_class_obj):
                return Response(
                    {'error': f'Student {student_obj.full_name} is not enrolled in this class.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        can_override = _user_has_perm(request.user, 'attendance.reopen')

        created_count = 0
        with transaction.atomic():
            # Lock the class row to serialize concurrent bulk_mark and reopen operations
            SchoolClass.objects.select_for_update().filter(id=school_class_obj.id).first()

            existing_submission = AttendanceSubmission.objects.select_for_update().filter(
                school_class_id=school_class_obj.id, date=date, is_locked=True
            ).first()
            if existing_submission and not can_override:
                return Response(
                    {'error': 'Attendance for this class and date has already been submitted and locked.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            for record in attendance_records:
                StudentAttendance.objects.update_or_create(
                    student_id=record['student_id'],
                    date=date,
                    defaults={
                        'school': school_class_obj.school,
                        'school_class_id': school_class_obj.id,
                        'term_id': term_id,
                        'status': record['status'],
                        'remarks': record.get('remarks', ''),
                        'is_locked': True,  # lock on submission
                    }
                )
                created_count += 1

            # Create or re-lock the submission record
            AttendanceSubmission.objects.update_or_create(
                school_class_id=school_class_obj.id,
                date=date,
                defaults={
                    'submitted_by': request.user,
                    'is_locked': True,
                }
            )

        # Send notifications to students and parents
        try:
            from accounts.models import Notification
            notifications = []

            for record in attendance_records:
                student = students_map.get(str(record['student_id']))
                if not student:
                    continue
                status_str = record['status']
                remarks_str = record.get('remarks', '')

                import datetime
                if isinstance(date, str):
                    try:
                        date_obj = datetime.datetime.strptime(date, "%Y-%m-%d").date()
                        date_str = date_obj.strftime('%B %d, %Y')
                    except Exception:
                        date_str = date
                else:
                    date_str = date.strftime('%B %d, %Y') if hasattr(date, 'strftime') else str(date)

                student_msg = f"You were marked {status_str} on {date_str}."
                if remarks_str:
                    student_msg += f" Remarks: {remarks_str}"
                notifications.append(
                    Notification(
                        school=school_class_obj.school,
                        sender=request.user,
                        recipient=student,
                        title=f"Attendance: {status_str.capitalize()}",
                        message=student_msg,
                        category='attendance',
                        audience='selected'
                    )
                )

                if hasattr(student, 'student_profile') and student.student_profile.parent:
                    parent = student.student_profile.parent
                    parent_msg = f"Your child, {student.full_name}, was marked {status_str} on {date_str}."
                    if remarks_str:
                        parent_msg += f" Remarks: {remarks_str}"
                    notifications.append(
                        Notification(
                            school=school_class_obj.school,
                            sender=request.user,
                            recipient=parent,
                            title=f"Attendance Alert: {student.first_name}",
                            message=parent_msg,
                            category='attendance',
                            audience='selected'
                        )
                    )
            if notifications:
                Notification.objects.bulk_create(notifications)
        except Exception as e:
            print(f"Error sending attendance notifications: {e}")

        return Response({'message': f'Attendance submitted and locked for {created_count} pupils.'})

    @action(detail=False, methods=['get'])
    def submission_status(self, request):
        """Check if a class has submitted attendance for a given date."""
        user = request.user
        class_id = request.query_params.get('school_class')
        date = request.query_params.get('date', timezone.now().date())
        school = self.get_active_school()
        from academics.models import SchoolClass
        cls_qs = SchoolClass.objects.filter(id=class_id)
        if school:
            cls_qs = cls_qs.filter(school=school)
        school_class = cls_qs.first()
        if not school_class:
            return Response({'error': 'Class not found.'}, status=status.HTTP_404_NOT_FOUND)
        if getattr(user, 'role', None) == 'teacher' and school_class.teacher_id != user.id:
            return Response({'error': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)
        if getattr(user, 'role', None) not in ('admin', 'teacher') and not user.is_staff:
            return Response({'error': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)

        submission = AttendanceSubmission.objects.filter(
            school_class=school_class, date=date
        ).select_related('submitted_by', 'reopened_by').first()
        if submission:
            return Response({
                'submitted': True,
                'is_locked': submission.is_locked,
                'submitted_by': submission.submitted_by.full_name if submission.submitted_by else None,
                'submitted_at': submission.submitted_at,
                'reopened_by': submission.reopened_by.full_name if submission.reopened_by else None,
                'reopened_at': submission.reopened_at,
                'reopen_reason': submission.reopen_reason or '',
            })
        return Response({'submitted': False, 'is_locked': False})

    @action(detail=False, methods=['post'])
    def reopen(self, request):
        """Authorized action to reopen a locked attendance submission with audit trail."""
        user = request.user
        if not _user_has_perm(user, 'attendance.reopen'):
            return Response({'error': 'You do not have permission to reopen attendance.'}, status=status.HTTP_403_FORBIDDEN)

        class_id = request.data.get('school_class')
        date = request.data.get('date')
        reason = str(request.data.get('reason', '')).strip()
        if not class_id or not date:
            return Response({'error': 'school_class and date are required.'}, status=status.HTTP_400_BAD_REQUEST)
        if not reason:
            return Response({'error': 'A non-empty reason is required to reopen locked attendance.'}, status=status.HTTP_400_BAD_REQUEST)

        school = self.get_active_school()
        from academics.models import SchoolClass
        with transaction.atomic():
            SchoolClass.objects.select_for_update().filter(id=class_id).first()
            sub_qs = AttendanceSubmission.objects.select_for_update().filter(
                school_class_id=class_id, date=date
            )
            if school:
                sub_qs = sub_qs.filter(school_class__school=school)
            submission = sub_qs.first()
            if not submission:
                return Response({'error': 'No submission found for this class and date.'}, status=status.HTTP_404_NOT_FOUND)
            if not submission.is_locked:
                return Response({'error': 'Attendance submission is already unlocked.'}, status=status.HTTP_400_BAD_REQUEST)

            now = timezone.now()
            submission.is_locked = False
            submission.reopened_by = user
            submission.reopened_at = now
            submission.reopen_reason = reason
            submission.save(update_fields=['is_locked', 'reopened_by', 'reopened_at', 'reopen_reason'])

            unlocked_count = StudentAttendance.objects.filter(
                school_class_id=submission.school_class_id,
                date=submission.date,
            ).update(is_locked=False)

        audit_meta = {
            'reason': reason,
            'submission_id': str(submission.id),
            'school_class_id': str(submission.school_class_id),
            'date': str(submission.date),
            'unlocked_records': unlocked_count,
        }
        request._audit_metadata = audit_meta
        raw_req = getattr(request, '_request', None)
        if raw_req is not None:
            raw_req._audit_metadata = audit_meta

        return Response({
            'message': 'Attendance reopened. Teacher can now modify it.',
            'reopened_at': submission.reopened_at,
            'reopen_reason': submission.reopen_reason,
            'unlocked_records': unlocked_count,
        })


class AttendanceSubmissionViewSet(TenantScopedViewSetMixin, viewsets.ReadOnlyModelViewSet):
    queryset = AttendanceSubmission.objects.all()
    serializer_class = AttendanceSubmissionSerializer
    permission_classes = [permissions.IsAuthenticated]
    tenant_field = 'school_class__school'

    def get_queryset(self):
        user = self.request.user
        queryset = super().get_queryset()
        if getattr(user, 'role', None) == 'teacher':
            queryset = queryset.filter(school_class__teacher=user)
        elif getattr(user, 'role', None) != 'admin' and not user.is_staff:
            return queryset.none()
        date = self.request.query_params.get('date')
        if date:
            queryset = queryset.filter(date=date)
        school_class = self.request.query_params.get('school_class')
        if school_class:
            queryset = queryset.filter(school_class_id=school_class)
        return queryset


class TeacherAttendanceViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = TeacherAttendance.objects.all()
    serializer_class = TeacherAttendanceSerializer
    permission_classes = [HasSchoolPermissionOrReadOnly]
    write_permission = 'teachers.manage'

    def get_queryset(self):
        user = self.request.user
        queryset = super().get_queryset()
        if user.role == 'teacher':
            return queryset.filter(teacher=user).order_by('-date', 'id')
        if user.role == 'admin' or user.is_staff:
            return queryset.order_by('-date', 'id')
        return queryset.none()
