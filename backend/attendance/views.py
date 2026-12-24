from rest_framework import viewsets, permissions, status
from rest_framework.response import Response
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from django.db import transaction
from django.utils import timezone
from accounts.permissions import IsAdminOrReadOnly, IsTeacherOrAdminWrite
from tenants.mixins import TenantScopedViewSetMixin
from .models import StudentAttendance, TeacherAttendance, AttendanceSubmission
from .serializers import StudentAttendanceSerializer, TeacherAttendanceSerializer, AttendanceSubmissionSerializer

class StudentAttendanceViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = StudentAttendance.objects.all()
    serializer_class = StudentAttendanceSerializer
    permission_classes = [IsTeacherOrAdminWrite]

    def _assert_can_modify_attendance(self, user, school_class, date, instance=None):
        active_school = self.get_active_school()
        if active_school and school_class and school_class.school_id != active_school.id:
            raise PermissionDenied("Class does not belong to your school.")
        if getattr(user, 'role', None) == 'admin' or user.is_staff:
            return
        if getattr(user, 'role', None) != 'teacher' or not school_class or school_class.teacher_id != user.id:
            raise PermissionDenied("You do not have permission to modify attendance for this class.")
        if instance and instance.is_locked:
            raise PermissionDenied("This attendance record is locked.")
        if AttendanceSubmission.objects.filter(school_class=school_class, date=date, is_locked=True).exists():
            raise PermissionDenied("Attendance for this class and date has already been submitted and locked.")

    def perform_create(self, serializer):
        school_class = serializer.validated_data.get('school_class')
        date = serializer.validated_data.get('date') or timezone.now().date()
        self._assert_can_modify_attendance(self.request.user, school_class, date)
        school = self.get_active_school()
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
        if getattr(request.user, 'role', None) not in ('admin', 'teacher') and not request.user.is_staff:
            return Response({'error': 'Only teachers and administrators can mark attendance.'}, status=status.HTTP_403_FORBIDDEN)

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

        if request.user.role == 'teacher' and school_class_obj.teacher_id != request.user.id:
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

        # Check if this class/date is locked by a previous submission.
        # Admins bypass this check so they can perform overrides.
        existing_submission = AttendanceSubmission.objects.filter(
            school_class_id=class_id, date=date, is_locked=True
        ).first()
        can_override = (
            request.user.has_school_permission('attendance.reopen')
            if hasattr(request.user, 'has_school_permission')
            else (getattr(request.user, 'role', None) == 'admin' or request.user.is_staff)
        )
        if existing_submission and not can_override:
            return Response(
                {'error': 'Attendance for this class and date has already been submitted and locked.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        from django.contrib.auth import get_user_model
        User = get_user_model()
        student_ids = [r['student_id'] for r in attendance_records if r.get('student_id')]
        valid_students_qs = User.objects.filter(id__in=student_ids, role='student').select_related('student_profile__parent')
        if school:
            valid_students_qs = valid_students_qs.filter(school=school)
        students_map = {str(u.id): u for u in valid_students_qs}
        if len(students_map) != len(set(str(sid) for sid in student_ids)):
            return Response({'error': 'One or more students do not belong to this school.'}, status=status.HTTP_400_BAD_REQUEST)

        created_count = 0
        with transaction.atomic():
            for record in attendance_records:
                obj, created = StudentAttendance.objects.update_or_create(
                    student_id=record['student_id'],
                    date=date,
                    defaults={
                        'school': school_class_obj.school,
                        'school_class_id': class_id,
                        'term_id': term_id,
                        'status': record['status'],
                        'remarks': record.get('remarks', ''),
                        'is_locked': True,  # lock on submission
                    }
                )
                created_count += 1

            # Create the submission record (lock)
            AttendanceSubmission.objects.update_or_create(
                school_class_id=class_id,
                date=date,
                defaults={
                    'submitted_by': request.user,
                    'is_locked': True,
                }
            )

        # Send notifications to students and parents
        try:
            from accounts.models import Notification
            from django.contrib.auth import get_user_model
            User = get_user_model()
            notifications = []
            
            # Fetch all students being marked to construct clean messages
            student_ids = [r['student_id'] for r in attendance_records]
            students_map = {str(u.id): u for u in User.objects.filter(id__in=student_ids).select_related('student_profile__parent')}
            
            for record in attendance_records:
                student = students_map.get(str(record['student_id']))
                if not student:
                    continue
                status_str = record['status']
                remarks_str = record.get('remarks', '')
                
                # Format date string
                import datetime
                if isinstance(date, str):
                    try:
                        date_obj = datetime.datetime.strptime(date, "%Y-%m-%d").date()
                        date_str = date_obj.strftime('%B %d, %Y')
                    except Exception:
                        date_str = date
                else:
                    date_str = date.strftime('%B %d, %Y') if hasattr(date, 'strftime') else str(date)
                
                # Notify Student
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
                
                # Notify Parent if exists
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
        ).first()
        if submission:
            return Response({
                'submitted': True,
                'is_locked': submission.is_locked,
                'submitted_by': submission.submitted_by.full_name if submission.submitted_by else None,
                'submitted_at': submission.submitted_at,
            })
        return Response({'submitted': False, 'is_locked': False})

    @action(detail=False, methods=['post'])
    def reopen(self, request):
        """Admin action to reopen a locked attendance submission."""
        user = request.user
        can_reopen = (
            user.has_school_permission('attendance.reopen')
            if hasattr(user, 'has_school_permission')
            else (getattr(user, 'role', None) == 'admin' or user.is_staff)
        )
        if not can_reopen:
            return Response({'error': 'You do not have permission to reopen attendance.'}, status=status.HTTP_403_FORBIDDEN)
        class_id = request.data.get('school_class')
        date = request.data.get('date')
        school = self.get_active_school()
        sub_qs = AttendanceSubmission.objects.filter(school_class_id=class_id, date=date)
        if school:
            sub_qs = sub_qs.filter(school_class__school=school)
        submission = sub_qs.first()
        if not submission:
            return Response({'error': 'No submission found for this class and date.'}, status=status.HTTP_404_NOT_FOUND)
        submission.is_locked = False
        submission.reopened_by = user
        submission.save()
        # Unlock all attendance records for that class/date
        StudentAttendance.objects.filter(school_class_id=class_id, date=date).update(is_locked=False)
        return Response({'message': 'Attendance reopened. Teacher can now modify it.'})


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
    permission_classes = [IsAdminOrReadOnly]

    def get_queryset(self):
        user = self.request.user
        queryset = super().get_queryset()
        if user.role == 'teacher':
            return queryset.filter(teacher=user).order_by('-date', 'id')
        if user.role == 'admin' or user.is_staff:
            return queryset.order_by('-date', 'id')
        return queryset.none()
