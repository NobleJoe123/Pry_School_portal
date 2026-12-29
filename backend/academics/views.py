import logging
from django.db import transaction
from rest_framework import viewsets, status
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated, IsAdminUser, BasePermission, SAFE_METHODS
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.permissions import AllowAny
from django.utils import timezone
from accounts.permissions import IsAdminOrReadOnly, IsTeacherOrAdminWrite
from tenants.permissions import HasSchoolPermissionOrReadOnly, HasSchoolPermissionOrReadOnlyAllowAny
from tenants.mixins import TenantScopedViewSetMixin
from finance.services import bill_enrolled_students_for_term

logger = logging.getLogger(__name__)
from .models import (
    AcademicYear, Term, ClassLevel, SchoolClass, Subject,
    AssessmentType, Assessment, StudentScore, ReportCard,
    SchoolEvent, LessonMaterial, BehaviorNote, ExamHall, ClassHistoryAccess,
    StudentClassHistory,
)
from .serializers import (
    AcademicYearSerializer, TermSerializer,
    ClassLevelSerializer, SchoolClassSerializer, SubjectSerializer,
    AssessmentTypeSerializer, AssessmentSerializer, StudentScoreSerializer,
    ReportCardSerializer, SchoolEventSerializer, LessonMaterialSerializer,
    BehaviorNoteSerializer, ExamHallSerializer, ClassHistoryAccessSerializer,
    StudentClassHistorySerializer,
)

class IsAdminOrReadOnlyAllowAny(BasePermission):
    """
    Allows read-only access (GET, HEAD, OPTIONS) to any user (even unauthenticated).
    Modifications require an authenticated admin user.
    """
    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return bool(
            request.user and
            request.user.is_authenticated and
            (getattr(request.user, 'role', None) == 'admin' or request.user.is_staff)
        )


def resolve_term_id(term_id_param, school=None):
    """
    Resolves term_id parameter. If term_id_param is 'REPLACE_WITH_CURRENT_TERM_ID'
    or empty/None, returns the primary key of the active Term for the given school (or None).
    """
    if not term_id_param or term_id_param == 'REPLACE_WITH_CURRENT_TERM_ID':
        qs = Term.objects.filter(is_current=True)
        if school is not None:
            qs = qs.filter(academic_year__school=school)
        current_term = qs.first()
        return current_term.id if current_term else None
    return term_id_param


class AcademicYearViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = AcademicYear.objects.all()
    serializer_class = AcademicYearSerializer
    permission_classes = [HasSchoolPermissionOrReadOnlyAllowAny]
    write_permission = 'academics.manage'
    tenant_field = 'school'

    @action(detail=True, methods=['post'], url_path='set-current')
    def set_current(self, request, pk=None):
        """
        Manually activates this AcademicYear as the current academic session
        STRICTLY within its own school.
        """
        year = self.get_object()
        school_id = year.school_id
        with transaction.atomic():
            ay_qs = AcademicYear.objects.exclude(id=year.id)
            if school_id is not None:
                ay_qs = ay_qs.filter(school_id=school_id)
            else:
                ay_qs = ay_qs.filter(school__isnull=True)
            ay_qs.update(is_current=False)
            year.is_current = True
            year.save()

            # Find or create 1st Term
            first_term = Term.objects.filter(academic_year=year).order_by('start_date').first()
            if not first_term:
                first_term = Term.objects.create(
                    academic_year=year,
                    name='1st Term',
                    start_date=year.start_date,
                    end_date=year.end_date,
                    is_current=True
                )
            else:
                t_qs = Term.objects.exclude(id=first_term.id)
                if school_id is not None:
                    t_qs = t_qs.filter(academic_year__school_id=school_id)
                else:
                    t_qs = t_qs.filter(academic_year__school__isnull=True)
                t_qs.update(is_current=False)
                first_term.is_current = True
                resumption_date_str = request.data.get('resumption_date') or request.data.get('start_date')
                if resumption_date_str:
                    try:
                        from datetime import datetime
                        if isinstance(resumption_date_str, str):
                            first_term.resumption_date = datetime.strptime(resumption_date_str, '%Y-%m-%d').date()
                        else:
                            first_term.resumption_date = resumption_date_str
                    except Exception:
                        pass
                first_term.save()

        # Auto-bill enrolled students for first_term (tenant-scoped service)
        fees_generated_count = bill_enrolled_students_for_term(
            first_term, request.user if request.user.is_authenticated else None
        )

        # Notify parents and teachers in this school only
        notifications_count = 0
        resumption_val = first_term.get_resumption_date()
        formatted_resumption = resumption_val.strftime('%A, %B %d, %Y') if resumption_val else "TBA"

        try:
            from accounts.models import Notification, User
            recipients = User.objects.filter(role__in=['teacher', 'parent'], is_active=True)
            if school_id is not None:
                recipients = recipients.filter(school_id=school_id)
            else:
                recipients = recipients.filter(school__isnull=True)
            notif_list = [
                Notification(
                    school_id=school_id,
                    sender=request.user if request.user.is_authenticated else None,
                    recipient=user,
                    title=f"Academic Session Activated: {year.name}",
                    message=f"Notice: The academic session {year.name} is now active. {first_term.name} has commenced with school resumption scheduled for {formatted_resumption}.",
                    category='academics',
                    audience='all'
                )
                for user in recipients
            ]
            if notif_list:
                Notification.objects.bulk_create(notif_list)
                notifications_count = len(notif_list)
        except Exception:
            logger.exception("Error creating session notifications for year %s", year.id)

        return Response({
            'message': f"Academic Session {year.name} and {first_term.name} are now active. Resumption set for {formatted_resumption}.",
            'academic_year': self.get_serializer(year).data,
            'term': TermSerializer(first_term).data,
            'notifications_sent': notifications_count,
            'fees_generated': fees_generated_count
        }, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='rollover')
    def rollover(self, request, pk=None):
        """
        Academic year rollover & student promotion STRICTLY scoped to target_year.school.
        """
        target_year = self.get_object()
        school_id = target_year.school_id
        from accounts.models import StudentProfile, User, Notification
        import re

        with transaction.atomic():
            lvl_qs = ClassLevel.objects.all()
            cls_qs = SchoolClass.objects.all()
            sp_qs = StudentProfile.objects.filter(status='active')
            if school_id is not None:
                lvl_qs = lvl_qs.filter(school_id=school_id)
                cls_qs = cls_qs.filter(school_id=school_id)
                sp_qs = sp_qs.filter(user__school_id=school_id)
            else:
                lvl_qs = lvl_qs.filter(school__isnull=True)
                cls_qs = cls_qs.filter(school__isnull=True)
                sp_qs = sp_qs.filter(user__school__isnull=True)

            levels = list(lvl_qs.order_by('numeric_level'))
            level_map = {lvl.numeric_level: lvl for lvl in levels}
            max_level_num = max([lvl.numeric_level for lvl in levels]) if levels else 6

            existing_target_classes = {c.name: c for c in cls_qs.filter(academic_year=target_year)}
            prior_classes = cls_qs.exclude(academic_year=target_year)
            class_names_to_create = set()
            for pc in prior_classes:
                class_names_to_create.add((pc.name, pc.level))
            for lvl in levels:
                class_names_to_create.add((lvl.name, lvl))

            for c_name, c_level in class_names_to_create:
                if c_name not in existing_target_classes:
                    created_cls = SchoolClass.objects.create(
                        school_id=school_id,
                        name=c_name,
                        level=c_level,
                        academic_year=target_year
                    )
                    existing_target_classes[c_name] = created_cls

            promoted_count = 0
            graduated_count = 0

            active_students = sp_qs.select_related('current_class', 'current_class__level', 'user')

            for sp in active_students:
                curr_class = sp.current_class
                if not curr_class or not curr_class.level:
                    continue

                from academics.services import record_student_class_history
                curr_numeric = curr_class.level.numeric_level
                if curr_numeric >= max_level_num or '6' in curr_class.level.name:
                    record_student_class_history(sp.user, curr_class, status='graduated')
                    sp.status = 'graduated'
                    sp.current_class = None
                    sp.save(update_fields=['status', 'current_class'])
                    graduated_count += 1
                else:
                    next_numeric = curr_numeric + 1
                    next_level = level_map.get(next_numeric)
                    if not next_level:
                        next_level = lvl_qs.filter(numeric_level__gt=curr_numeric).order_by('numeric_level').first()

                    if next_level:
                        curr_level_name = curr_class.level.name
                        if curr_class.name.startswith(curr_level_name):
                            suffix = curr_class.name[len(curr_level_name):]
                            next_class_name = f"{next_level.name}{suffix}"
                        else:
                            next_class_name = re.sub(r'\d+', str(next_numeric), curr_class.name)
                            if next_class_name == curr_class.name:
                                next_class_name = next_level.name

                        target_cls = cls_qs.filter(academic_year=target_year, name__iexact=next_class_name).first()
                        if not target_cls:
                            target_cls = cls_qs.filter(academic_year=target_year, level=next_level).first()
                        if not target_cls:
                            target_cls = SchoolClass.objects.create(
                                school_id=school_id,
                                name=next_class_name,
                                level=next_level,
                                academic_year=target_year
                            )
                        record_student_class_history(sp.user, curr_class, status='promoted')
                        sp.current_class = target_cls
                        sp.save(update_fields=['current_class'])
                        record_student_class_history(sp.user, target_cls, status='enrolled')
                        promoted_count += 1

            # Activate target academic year within its school
            ay_qs = AcademicYear.objects.exclude(id=target_year.id)
            if school_id is not None:
                ay_qs = ay_qs.filter(school_id=school_id)
            else:
                ay_qs = ay_qs.filter(school__isnull=True)
            ay_qs.update(is_current=False)
            target_year.is_current = True
            target_year.save()

            # Activate 1st Term within its school
            first_term = Term.objects.filter(academic_year=target_year).order_by('start_date').first()
            if not first_term:
                first_term = Term.objects.create(
                    academic_year=target_year,
                    name='1st Term',
                    start_date=target_year.start_date,
                    end_date=target_year.end_date,
                    is_current=True
                )
            else:
                t_qs = Term.objects.exclude(id=first_term.id)
                if school_id is not None:
                    t_qs = t_qs.filter(academic_year__school_id=school_id)
                else:
                    t_qs = t_qs.filter(academic_year__school__isnull=True)
                t_qs.update(is_current=False)
                first_term.is_current = True
                first_term.save()

        # Invoicing / auto-bill active students in this school for 1st term
        fees_generated_count = bill_enrolled_students_for_term(
            first_term, request.user if request.user.is_authenticated else None
        )

        # Broadcast notification within this school only
        notifications_count = 0
        try:
            recipients = User.objects.filter(role__in=['teacher', 'parent'], is_active=True)
            if school_id is not None:
                recipients = recipients.filter(school_id=school_id)
            else:
                recipients = recipients.filter(school__isnull=True)
            notifs = [
                Notification(
                    school_id=school_id,
                    sender=request.user if request.user.is_authenticated else None,
                    recipient=u,
                    title=f"New Academic Session: {target_year.name}",
                    message=(
                        f"Academic year rollover completed! Welcome to {target_year.name}. "
                        f"{first_term.name} is now in session. {promoted_count} pupils promoted, "
                        f"{graduated_count} Primary 6 pupils graduated."
                    ),
                    category='academics',
                    audience='all'
                )
                for u in recipients
            ]
            if notifs:
                Notification.objects.bulk_create(notifs)
                notifications_count = len(notifs)
        except Exception:
            logger.exception("Error creating rollover notifications for year %s", target_year.id)

        return Response({
            'message': f"Rollover to {target_year.name} completed successfully. {promoted_count} pupils promoted, {graduated_count} graduated.",
            'academic_year': self.get_serializer(target_year).data,
            'term': TermSerializer(first_term).data,
            'promoted_count': promoted_count,
            'graduated_count': graduated_count,
            'fees_generated': fees_generated_count,
            'notifications_sent': notifications_count
        }, status=status.HTTP_200_OK)


class TermViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = Term.objects.all()
    serializer_class = TermSerializer
    permission_classes = [HasSchoolPermissionOrReadOnlyAllowAny]
    write_permission = 'academics.manage'
    tenant_field = 'academic_year__school'

    @action(detail=True, methods=['post'], url_path='set-current')
    def set_current(self, request, pk=None):
        """
        Mark this term as active/current, update resumption_date if provided,
        dispatch notifications to parents & teachers, and auto-generate/refresh
        new term school fees for all active enrolled students.
        """
        term = self.get_object()
        resumption_date_str = request.data.get('resumption_date') or request.data.get('start_date')
        
        if resumption_date_str:
            try:
                from datetime import datetime
                if isinstance(resumption_date_str, str):
                    term.resumption_date = datetime.strptime(resumption_date_str, '%Y-%m-%d').date()
                else:
                    term.resumption_date = resumption_date_str
            except Exception as e:
                print(f"Resumption date parsing error: {e}")

        term.is_current = True
        term.save()

        # 1. Dispatch Automated In-App Notifications to Parents & Teachers in this school
        notifications_count = 0
        resumption_date_val = term.get_resumption_date()
        formatted_resumption = resumption_date_val.strftime('%A, %B %d, %Y') if resumption_date_val else "TBA"
        school_id = term.academic_year.school_id if term.academic_year_id else None

        try:
            from accounts.models import Notification, User
            recipients = User.objects.filter(role__in=['teacher', 'parent'], is_active=True)
            if school_id is not None:
                recipients = recipients.filter(school_id=school_id)
            else:
                recipients = recipients.filter(school__isnull=True)

            notif_list = [
                Notification(
                    school_id=school_id,
                    sender=request.user if request.user.is_authenticated else None,
                    recipient=user,
                    title=f"Academic Term Update: {term.name}",
                    message=f"Notice: {term.name} ({term.academic_year.name}) is now active. School resumption date is set for {formatted_resumption}.",
                    category='academics',
                    audience='all'
                )
                for user in recipients
            ]
            if notif_list:
                Notification.objects.bulk_create(notif_list)
                notifications_count = len(notif_list)
        except Exception:
            logger.exception("Error creating term notifications for term %s", term.id)

        # 2. Auto-Generate / Refresh School Fees for the Active Term
        fees_generated_count = bill_enrolled_students_for_term(term, request.user if request.user.is_authenticated else None)

        serializer = self.get_serializer(term)
        return Response({
            'message': f"{term.name} ({term.academic_year.name}) is now active. Resumption date set for {formatted_resumption}.",
            'term': serializer.data,
            'notifications_sent': notifications_count,
            'fees_generated': fees_generated_count
        }, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='transition-vacation')
    def transition_vacation(self, request, pk=None):
        """
        Transitions the specified term into vacation period, calculates the next term's
        resumption date, and broadcasts notifications to teachers and parents with the
        added message of when the next term begins.
        """
        term = self.get_object()
        next_term = term.get_next_term()
        
        custom_resumption = request.data.get('resumption_date')
        if custom_resumption:
            try:
                from datetime import datetime
                resumption_val = datetime.strptime(custom_resumption, '%Y-%m-%d').date()
            except Exception:
                resumption_val = next_term.get_resumption_date() if next_term else None
        else:
            resumption_val = next_term.get_resumption_date() if next_term else None

        formatted_resumption = resumption_val.strftime('%A, %B %d, %Y') if resumption_val else "a date to be announced soon"

        # Dispatch vacation notification to teachers and parents in this school
        notifications_count = 0
        school_id = term.academic_year.school_id if term.academic_year_id else None
        try:
            from accounts.models import Notification, User
            recipients = User.objects.filter(role__in=['teacher', 'parent'], is_active=True)
            if school_id is not None:
                recipients = recipients.filter(school_id=school_id)
            else:
                recipients = recipients.filter(school__isnull=True)

            notif_list = [
                Notification(
                    school_id=school_id,
                    sender=request.user if request.user.is_authenticated else None,
                    recipient=user,
                    title=f"Vacation Period: {term.name} Ended",
                    message=f"The {term.name} ({term.academic_year.name}) has officially come to an end and the vacation period has commenced. Please note that the next term begins on {formatted_resumption}.",
                    category='academics',
                    audience='all'
                )
                for user in recipients
            ]
            if notif_list:
                Notification.objects.bulk_create(notif_list)
                notifications_count = len(notif_list)
        except Exception:
            logger.exception("Error creating vacation notifications for term %s", term.id)

        return Response({
            'message': f"{term.name} vacation period initiated. Resumption notice sent for {formatted_resumption}.",
            'next_term_resumption': str(resumption_val) if resumption_val else None,
            'notifications_sent': notifications_count
        }, status=status.HTTP_200_OK)

class ClassLevelViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = ClassLevel.objects.all()
    serializer_class = ClassLevelSerializer
    permission_classes = [HasSchoolPermissionOrReadOnly]
    write_permission = 'academics.manage'

class SchoolClassViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = SchoolClass.objects.all()
    serializer_class = SchoolClassSerializer
    permission_classes = [HasSchoolPermissionOrReadOnly]
    write_permission = 'academics.manage'

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        # Teachers without academics.manage only see their own class; admins / exam officers see all
        can_manage = hasattr(user, 'has_school_permission') and user.has_school_permission('academics.manage')
        if user.is_authenticated and user.role == 'teacher' and not can_manage:
            queryset = queryset.filter(teacher=user)
        return queryset

class SubjectViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = Subject.objects.all()
    serializer_class = SubjectSerializer
    permission_classes = [HasSchoolPermissionOrReadOnly]
    write_permission = 'academics.manage'

class AssessmentTypeViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = AssessmentType.objects.all()
    serializer_class = AssessmentTypeSerializer
    permission_classes = [HasSchoolPermissionOrReadOnly]
    write_permission = 'academics.manage'
    tenant_field = 'school'

class AssessmentViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = Assessment.objects.all()
    serializer_class = AssessmentSerializer
    permission_classes = [HasSchoolPermissionOrReadOnly]
    write_permission = 'academics.manage'
    tenant_field = 'school_class__school'

class StudentScoreViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = StudentScore.objects.all()
    serializer_class = StudentScoreSerializer
    permission_classes = [IsTeacherOrAdminWrite]
    tenant_field = 'assessment__school_class__school'

    def _assert_can_modify_assessment(self, user, assessment):
        if getattr(user, 'role', None) == 'admin' or user.is_staff:
            return
        if getattr(user, 'role', None) == 'teacher' and assessment.school_class.teacher_id == user.id:
            return
        raise PermissionDenied("You do not have permission to modify scores for this class.")

    def _assert_result_not_published(self, student_id, term_id):
        if student_id and term_id and ReportCard.objects.select_for_update().filter(
            student_id=student_id, term_id=term_id, is_published=True
        ).exists():
            raise ValidationError({
                'error': 'Results for this pupil and term have been published and are locked. Reopen the report card before modifying scores.'
            })

    def _lock_students(self, student_ids):
        from accounts.models import User as PortalUser
        ordered_ids = sorted({str(sid) for sid in student_ids if sid})
        if ordered_ids:
            list(PortalUser.objects.select_for_update().filter(id__in=ordered_ids).order_by('id'))

    def perform_create(self, serializer):
        assessment = serializer.validated_data.get('assessment')
        student = serializer.validated_data.get('student')
        if assessment:
            self._assert_can_modify_assessment(self.request.user, assessment)
        with transaction.atomic():
            if student:
                self._lock_students([student.id])
                if assessment:
                    self._assert_result_not_published(student.id, assessment.term_id)
            serializer.save()

    def perform_update(self, serializer):
        instance = self.get_object()
        self._assert_can_modify_assessment(self.request.user, instance.assessment)
        next_assessment = serializer.validated_data.get('assessment')
        next_student = serializer.validated_data.get('student', instance.student)
        if next_assessment and next_assessment != instance.assessment:
            self._assert_can_modify_assessment(self.request.user, next_assessment)
        target_assessment = next_assessment or instance.assessment
        with transaction.atomic():
            self._lock_students([instance.student_id, getattr(next_student, 'id', None)])
            self._assert_result_not_published(instance.student_id, instance.assessment.term_id)
            if next_student and target_assessment:
                self._assert_result_not_published(next_student.id, target_assessment.term_id)
            serializer.save()

    def perform_destroy(self, instance):
        self._assert_can_modify_assessment(self.request.user, instance.assessment)
        with transaction.atomic():
            self._lock_students([instance.student_id])
            self._assert_result_not_published(instance.student_id, instance.assessment.term_id)
            instance.delete()

    def get_queryset(self):
        user = self.request.user
        queryset = super().get_queryset()
        from django.db.models import Exists, OuterRef

        if user.role == 'student':
            queryset = queryset.filter(
                student=user
            ).filter(
                Exists(
                    ReportCard.objects.filter(
                        student_id=OuterRef('student_id'),
                        term_id=OuterRef('assessment__term_id'),
                        is_published=True
                    )
                )
            )
        elif user.role == 'parent':
            queryset = queryset.filter(
                student__student_profile__parent=user
            ).filter(
                Exists(
                    ReportCard.objects.filter(
                        student_id=OuterRef('student_id'),
                        term_id=OuterRef('assessment__term_id'),
                        is_published=True
                    )
                )
            )
        elif user.role == 'teacher':
            queryset = queryset.filter(assessment__school_class__teacher=user)
            
        class_id = self.request.query_params.get('school_class')
        if class_id:
            queryset = queryset.filter(assessment__school_class_id=class_id)
            
        subject_id = self.request.query_params.get('subject')
        if subject_id:
            queryset = queryset.filter(assessment__subject_id=subject_id)
            
        term_param = self.request.query_params.get('term')
        if term_param:
            term_id = resolve_term_id(term_param, school=self.get_active_school())
            if term_id:
                queryset = queryset.filter(assessment__term_id=term_id)
        elif not self.kwargs.get('pk'):
            term_id = resolve_term_id(None, school=self.get_active_school())
            if term_id:
                queryset = queryset.filter(assessment__term_id=term_id)
            
        assessment_type_id = self.request.query_params.get('assessment_type')
        if assessment_type_id:
            queryset = queryset.filter(assessment__assessment_type_id=assessment_type_id)
            
        student_id = self.request.query_params.get('student')
        if student_id:
            queryset = queryset.filter(student_id=student_id)
            
        return queryset

    @action(detail=False, methods=['post'])
    def bulk_record(self, request):
        if getattr(request.user, 'role', None) not in ('admin', 'teacher') and not request.user.is_staff:
            return Response({'error': 'Only teachers and administrators can record scores.'}, status=status.HTTP_403_FORBIDDEN)

        data = request.data
        class_id = data.get('school_class')
        school = self.get_active_school()
        from decimal import Decimal, InvalidOperation
        from tenants.mixins import scope_qs_by_tenant

        cls_qs = scope_qs_by_tenant(SchoolClass.objects.filter(id=class_id), request, school, 'school')
        school_class_obj = cls_qs.first()
        if not school_class_obj:
            return Response({'error': 'Class not found in this school.'}, status=status.HTTP_404_NOT_FOUND)

        if request.user.role == 'teacher' and school_class_obj.teacher_id != request.user.id:
            return Response({'error': 'You do not have permission to enter scores for this class.'}, status=status.HTTP_403_FORBIDDEN)

        subject_id = data.get('subject')
        assessment_type_id = data.get('assessment_type')
        date_administered = data.get('date', timezone.now().date())
        records = data.get('records', [])

        term_id = resolve_term_id(data.get('term'), school=school)
        if not term_id:
            return Response({'error': 'No current term configured.'}, status=status.HTTP_400_BAD_REQUEST)

        subject_obj = scope_qs_by_tenant(Subject.objects.filter(id=subject_id), request, school, 'school').first()
        if not subject_obj:
            return Response({'error': 'Subject not found in this school.'}, status=status.HTTP_404_NOT_FOUND)

        term_obj = scope_qs_by_tenant(Term.objects.filter(id=term_id), request, school, 'academic_year__school').first()
        if not term_obj:
            return Response({'error': 'Term not found in this school.'}, status=status.HTTP_404_NOT_FOUND)

        assessment_type_obj = scope_qs_by_tenant(
            AssessmentType.objects.filter(id=assessment_type_id), request, school, 'school'
        ).first()
        if not assessment_type_obj:
            return Response({'error': 'Assessment type not found in this school.'}, status=status.HTTP_404_NOT_FOUND)

        # Validate assessment configuration & academic context before any write
        if assessment_type_obj.max_score is None or assessment_type_obj.max_score <= 0:
            return Response({'error': 'Assessment type maximum score must be greater than zero.'}, status=status.HTTP_400_BAD_REQUEST)
        if assessment_type_obj.weight is None or assessment_type_obj.weight <= Decimal('0') or assessment_type_obj.weight > Decimal('100'):
            return Response({'error': 'Assessment type weight must be between 0 and 100.'}, status=status.HTTP_400_BAD_REQUEST)
        if school_class_obj.academic_year_id != term_obj.academic_year_id:
            return Response({'error': 'Term does not belong to the class academic year.'}, status=status.HTTP_400_BAD_REQUEST)
        if subject_obj.school_class_id and subject_obj.school_class_id != school_class_obj.id:
            return Response({'error': 'Subject is not assigned to this class.'}, status=status.HTTP_400_BAD_REQUEST)
        if subject_obj.level_id and school_class_obj.level_id and subject_obj.level_id != school_class_obj.level_id:
            return Response({'error': 'Subject does not belong to this class level.'}, status=status.HTTP_400_BAD_REQUEST)

        from accounts.models import User as PortalUser
        student_ids = [r.get('student_id') for r in records if r.get('student_id')]
        if len(student_ids) != len(records):
            return Response({'error': 'Every record must include a valid student_id.'}, status=status.HTTP_400_BAD_REQUEST)

        valid_students_qs = scope_qs_by_tenant(
            PortalUser.objects.filter(id__in=student_ids, role='student').select_related('student_profile'),
            request, school, 'school'
        )
        valid_students_map = {str(u.id): u for u in valid_students_qs}
        if len(valid_students_map) != len(set(str(sid) for sid in student_ids)):
            return Response({'error': 'One or more students do not belong to this school.'}, status=status.HTTP_400_BAD_REQUEST)

        # Pre-validate EVERY record (class enrollment + score bounds) before committing anything
        from academics.services import student_belongs_to_class
        max_score_dec = Decimal(str(assessment_type_obj.max_score))
        record_errors = []
        validated_records = []
        for idx, record in enumerate(records):
            sid = str(record['student_id'])
            student_obj = valid_students_map[sid]
            if not student_belongs_to_class(student_obj, school_class_obj):
                record_errors.append({
                    'index': idx,
                    'student_id': sid,
                    'error': 'Student is not enrolled in this class.',
                })
                continue

            raw_score = record.get('score_obtained')
            if raw_score is None or raw_score == '':
                validated_records.append((sid, None, record.get('remarks', '')))
                continue

            try:
                score_dec = Decimal(str(raw_score))
            except (InvalidOperation, TypeError, ValueError):
                record_errors.append({
                    'index': idx,
                    'student_id': sid,
                    'error': 'Invalid numeric score.',
                })
                continue

            if score_dec < Decimal('0'):
                record_errors.append({
                    'index': idx,
                    'student_id': sid,
                    'error': 'Score cannot be negative.',
                })
                continue
            if score_dec > max_score_dec:
                record_errors.append({
                    'index': idx,
                    'student_id': sid,
                    'error': f'Score {score_dec} exceeds maximum score of {max_score_dec}.',
                })
                continue

            validated_records.append((sid, score_dec, record.get('remarks', '')))

        if record_errors:
            return Response(
                {
                    'error': 'Bulk score submission contains invalid records; no scores were saved.',
                    'record_errors': record_errors,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            # Lock student rows in deterministic order to serialize with concurrent publication
            self._lock_students(student_ids)

            locked_student_ids = list(
                ReportCard.objects.select_for_update().filter(
                    student_id__in=student_ids,
                    term_id=term_id,
                    is_published=True,
                ).values_list('student_id', flat=True)
            )
            if locked_student_ids:
                return Response(
                    {
                        'error': 'Cannot modify scores for pupils whose report cards are already published for this term. Reopen their report cards first.',
                        'locked_student_ids': [str(sid) for sid in locked_student_ids],
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            assessment, _ = Assessment.objects.get_or_create(
                school_class_id=class_id,
                subject_id=subject_id,
                term_id=term_id,
                assessment_type_id=assessment_type_id,
                defaults={
                    'name': f"Assessment {date_administered}",
                    'date_administered': date_administered
                }
            )

            created_count = 0
            for sid, score_dec, remarks in validated_records:
                if score_dec is None:
                    StudentScore.objects.filter(student_id=sid, assessment=assessment).delete()
                else:
                    StudentScore.objects.update_or_create(
                        student_id=sid,
                        assessment=assessment,
                        defaults={
                            'score_obtained': score_dec,
                            'remarks': remarks,
                        }
                    )
                    created_count += 1
        
        # Send notification to students and parents
        try:
            from accounts.models import User as PortalUser, Notification
            notifications = []
            
            student_ids = [r['student_id'] for r in records if r.get('score_obtained') is not None and r.get('score_obtained') != '']
            students_map = {str(u.id): u for u in PortalUser.objects.filter(id__in=student_ids).select_related('student_profile__parent')}
            
            for record in records:
                student = students_map.get(str(record['student_id']))
                score = record.get('score_obtained')
                if not student or score is None or score == '':
                    continue
                
                subj_name = assessment.subject.name
                ass_name = assessment.assessment_type.name
                
                # Student Notice
                student_msg = f"Your score of {score} has been entered for {subj_name} ({ass_name})."
                notifications.append(
                    Notification(
                        school=school_class_obj.school,
                        sender=request.user,
                        recipient=student,
                        title=f"Score Entered: {subj_name}",
                        message=student_msg,
                        category='academics',
                        audience='selected'
                    )
                )
                
            if notifications:
                Notification.objects.bulk_create(notifications)
        except Exception as e:
            print(f"Error sending score notifications: {e}")
        
        return Response({'message': f'Successfully updated {created_count} scores.'})


def send_report_card_notifications(report_card, user, is_new=False, was_published=False):
    try:
        from accounts.models import User as PortalUser, Notification
        notifications = []
        school_id = report_card.term.academic_year.school_id if (report_card.term_id and report_card.term.academic_year_id) else None

        # If it was just published
        if report_card.is_published and not was_published:
            student = report_card.student
            term_name = report_card.term.name

            # Notify Student
            notifications.append(
                Notification(
                    school_id=school_id,
                    sender=user,
                    recipient=student,
                    title=f"Report Card Published: {term_name}",
                    message=f"Your terminal report card for {term_name} has been published. You can now view and print it.",
                    category='academics',
                    audience='selected'
                )
            )

            # Notify Parent
            if hasattr(student, 'student_profile') and student.student_profile.parent:
                parent = student.student_profile.parent
                notifications.append(
                    Notification(
                        school_id=school_id,
                        sender=user,
                        recipient=parent,
                        title=f"Report Card Published: {student.first_name}",
                        message=f"The official report card for {student.full_name} for {term_name} has been published by the administration. You can now view it under the Academics section.",
                        category='academics',
                        audience='selected'
                    )
                )

        # If a teacher added/updated comments (and it's not published yet)
        elif user.role == 'teacher':
            # Notify Admins in the SAME school only
            admins = PortalUser.objects.filter(role='admin', is_active=True)
            if school_id is not None:
                admins = admins.filter(school_id=school_id)
            else:
                admins = admins.filter(school__isnull=True)
            student_name = report_card.student.full_name
            term_name = report_card.term.name

            for admin in admins:
                notifications.append(
                    Notification(
                        school_id=school_id,
                        sender=user,
                        recipient=admin,
                        title=f"Report Submitted: {student_name}",
                        message=f"Teacher {user.full_name} has submitted/updated the report card details for {student_name} ({term_name}). Please review and publish the report card.",
                        category='academics',
                        audience='selected'
                    )
                )

        if notifications:
            Notification.objects.bulk_create(notifications)
    except Exception:
        logger.exception("Error dispatching report card notifications for report %s", report_card.id)


class ReportCardViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = ReportCard.objects.all()
    serializer_class = ReportCardSerializer
    permission_classes = [IsTeacherOrAdminWrite]
    tenant_field = 'term__academic_year__school'

    def _assert_teacher_owns_student_class(self, user, student):
        if getattr(user, 'role', None) == 'admin' or user.is_staff:
            return
        profile = getattr(student, 'student_profile', None)
        if getattr(user, 'role', None) == 'teacher' and profile and profile.current_class and profile.current_class.teacher_id == user.id:
            return
        raise PermissionDenied("You do not have permission to modify report cards for this pupil.")

    def get_queryset(self):
        user = self.request.user
        queryset = super().get_queryset()
        
        if user.role == 'student':
            queryset = queryset.filter(student=user, is_published=True)
        elif user.role == 'parent':
            queryset = queryset.filter(student__student_profile__parent=user, is_published=True)
        elif user.role == 'teacher':
            can_publish = hasattr(user, 'has_school_permission') and user.has_school_permission('reports.publish')
            if not can_publish:
                queryset = queryset.filter(student__student_profile__current_class__teacher=user)
            
        student_id = self.request.query_params.get('student')
        if student_id:
            queryset = queryset.filter(student_id=student_id)
            
        school_class_id = self.request.query_params.get('school_class')
        if school_class_id:
            queryset = queryset.filter(student__student_profile__current_class_id=school_class_id)
            
        term_param = self.request.query_params.get('term')
        if term_param:
            term_id = resolve_term_id(term_param, school=self.get_active_school())
            if term_id:
                queryset = queryset.filter(term_id=term_id)
        elif not self.kwargs.get('pk'):
            term_id = resolve_term_id(None, school=self.get_active_school())
            if term_id:
                queryset = queryset.filter(term_id=term_id)

        return queryset

    def _lock_students(self, student_ids):
        from accounts.models import User as PortalUser
        ordered_ids = sorted({str(sid) for sid in student_ids if sid})
        if ordered_ids:
            list(PortalUser.objects.select_for_update().filter(id__in=ordered_ids).order_by('id'))

    def _can_publish_reports(self, user):
        if hasattr(user, 'has_school_permission'):
            return user.has_school_permission('reports.publish')
        return getattr(user, 'role', None) == 'admin' or user.is_staff

    def perform_create(self, serializer):
        from academics.services import validate_and_calculate_report_card

        student = serializer.validated_data.get('student')
        term = serializer.validated_data.get('term')
        publishing = bool(serializer.validated_data.get('is_published', False))
        if student:
            self._assert_teacher_owns_student_class(self.request.user, student)
        if publishing and not self._can_publish_reports(self.request.user):
            raise PermissionDenied("You do not have permission to publish report cards.")

        with transaction.atomic():
            if student:
                self._lock_students([student.id])
            if publishing:
                validate_and_calculate_report_card(student, term)
            report_card = serializer.save()
        send_report_card_notifications(report_card, self.request.user, is_new=True, was_published=False)

    def perform_update(self, serializer):
        from academics.services import validate_and_calculate_report_card

        old_instance = self.get_object()
        self._assert_teacher_owns_student_class(self.request.user, old_instance.student)
        publishing = bool(serializer.validated_data.get('is_published', False))
        if publishing and not self._can_publish_reports(self.request.user):
            raise PermissionDenied("You do not have permission to publish report cards.")

        with transaction.atomic():
            self._lock_students([old_instance.student_id])
            locked_rc = ReportCard.objects.select_for_update().get(pk=old_instance.pk)
            if locked_rc.is_published:
                raise ValidationError({
                    'error': 'Published report cards are locked. Reopen the report card explicitly with a reason before modifying.'
                })
            if publishing:
                validate_and_calculate_report_card(locked_rc.student, locked_rc.term)
            was_published = locked_rc.is_published
            report_card = serializer.save()
        send_report_card_notifications(report_card, self.request.user, is_new=False, was_published=was_published)

    def perform_destroy(self, instance):
        if getattr(self.request.user, 'role', None) != 'admin' and not self.request.user.is_staff:
            raise PermissionDenied("Only administrators can delete report cards.")
        if instance.is_published:
            raise ValidationError({
                'error': 'Published report cards cannot be deleted. Reopen the report card explicitly first.'
            })
        instance.delete()

    @action(detail=True, methods=['post'], url_path='reopen')
    def reopen(self, request, pk=None):
        """
        Explicitly reopen (unpublish) a published report card so authorized staff
        can make audited corrections. Requires `reports.publish` permission and a reason.
        """
        can_publish = (
            request.user.has_school_permission('reports.publish')
            if hasattr(request.user, 'has_school_permission')
            else (getattr(request.user, 'role', None) == 'admin' or request.user.is_staff)
        )
        if not can_publish:
            return Response(
                {'error': 'You do not have permission to reopen published report cards.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        reason = (request.data.get('reason') or '').strip()
        if not reason:
            return Response(
                {'error': 'A non-empty reason is required to reopen a published report card.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        report_card = self.get_object()
        if not report_card.is_published:
            return Response(
                {'error': 'This report card is not currently published.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            self._lock_students([report_card.student_id])
            locked_rc = ReportCard.objects.select_for_update().get(pk=report_card.pk)
            if not locked_rc.is_published:
                return Response(
                    {'error': 'This report card is not currently published.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            locked_rc.is_published = False
            locked_rc.save(update_fields=['is_published', 'updated_at'])

        audit_meta = {
            'reason': reason[:500],
            'report_card_id': str(locked_rc.id),
            'student_id': str(locked_rc.student_id),
            'term_id': str(locked_rc.term_id),
        }
        request._audit_metadata = audit_meta
        if hasattr(request, '_request'):
            request._request._audit_metadata = audit_meta

        return Response({
            'message': 'Report card reopened for editing.',
            'report_card': self.get_serializer(locked_rc).data,
            'reason': reason,
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'])
    def bulk_comment_and_publish(self, request):
        can_publish = (
            request.user.has_school_permission('reports.publish')
            if hasattr(request.user, 'has_school_permission')
            else (getattr(request.user, 'role', None) == 'admin' or request.user.is_staff)
        )
        if not can_publish:
            return Response({'error': 'You do not have permission to publish report cards.'}, status=status.HTTP_403_FORBIDDEN)

        from academics.services import validate_and_calculate_report_card

        data = request.data
        records = data.get('records', [])  # list of {student_id, admin_remarks, is_published}
        school = self.get_active_school()
        from tenants.mixins import scope_qs_by_tenant

        term_id = resolve_term_id(data.get('term'), school=school)
        if not term_id:
            return Response({'error': 'No current term configured.'}, status=status.HTTP_400_BAD_REQUEST)

        term_obj = scope_qs_by_tenant(Term.objects.filter(id=term_id), request, school, 'academic_year__school').first()
        if not term_obj:
            return Response({'error': 'Term not found in this school.'}, status=status.HTTP_404_NOT_FOUND)

        from accounts.models import User as PortalUser
        student_ids = [r['student_id'] for r in records if r.get('student_id')]
        valid_students_qs = PortalUser.objects.filter(id__in=student_ids, role='student').select_related('student_profile__current_class')
        if school:
            valid_students_qs = scope_qs_by_tenant(valid_students_qs, request, school, 'school')
        valid_students_map = {str(u.id): u for u in valid_students_qs}
        if len(valid_students_map) != len(set(str(sid) for sid in student_ids)):
            return Response({'error': 'One or more students do not belong to this school.'}, status=status.HTTP_400_BAD_REQUEST)

        updated_count = 0
        published_notifications = []
        with transaction.atomic():
            self._lock_students(student_ids)
            locked_student_ids = list(
                ReportCard.objects.select_for_update().filter(
                    student_id__in=student_ids,
                    term_id=term_id,
                    is_published=True,
                ).values_list('student_id', flat=True)
            )
            if locked_student_ids:
                return Response(
                    {
                        'error': 'Cannot modify already-published report cards via bulk publish. Reopen them explicitly first.',
                        'locked_student_ids': [str(sid) for sid in locked_student_ids],
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Validate ALL records slated for publication BEFORE writing any report card (no partial publication)
            validation_errors = []
            for idx, record in enumerate(records):
                if record.get('is_published', False):
                    sid = str(record['student_id'])
                    try:
                        validate_and_calculate_report_card(valid_students_map[sid], term_obj)
                    except ValidationError as exc:
                        validation_errors.append({
                            'index': idx,
                            'student_id': sid,
                            'errors': exc.detail,
                        })
            if validation_errors:
                return Response(
                    {
                        'error': 'Bulk publication validation failed; no report cards were published.',
                        'validation_errors': validation_errors,
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            for record in records:
                student_id = record['student_id']
                old_rc = ReportCard.objects.filter(student_id=student_id, term_id=term_id).first()
                was_published = old_rc.is_published if old_rc else False

                defaults = {
                    'admin_remarks': record.get('admin_remarks', record.get('remarks', '')),
                    'is_published': record.get('is_published', False),
                }
                if 'psychomotor' in record:
                    defaults['psychomotor'] = record['psychomotor']

                rc, created = ReportCard.objects.update_or_create(
                    student_id=student_id,
                    term_id=term_id,
                    defaults=defaults
                )
                published_notifications.append((rc, created, was_published))
                updated_count += 1

        for rc, created, was_published in published_notifications:
            send_report_card_notifications(rc, request.user, is_new=created, was_published=was_published)

        return Response({'message': f'Successfully updated {updated_count} report cards.'})


class LessonMaterialViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    """CRUD for lesson notes/plans. Teachers own their materials;
       admins can view all and change status."""

    queryset = LessonMaterial.objects.select_related(
        'teacher', 'school_class', 'subject', 'term', 'term__academic_year'
    ).all()
    serializer_class = LessonMaterialSerializer
    permission_classes = [IsTeacherOrAdminWrite]
    tenant_field = 'school_class__school'

    def get_queryset(self):
        qs  = super().get_queryset()
        user = self.request.user

        if user.role == 'teacher':
            can_manage = hasattr(user, 'has_school_permission') and user.has_school_permission('academics.manage')
            if not can_manage:
                qs = qs.filter(teacher=user)
        elif user.role == 'student':
            profile = getattr(user, 'student_profile', None)
            if profile and profile.current_class_id:
                qs = qs.filter(status='approved', school_class_id=profile.current_class_id)
            else:
                return qs.none()
        elif user.role == 'parent':
            child_class_ids = list(
                user.children.exclude(current_class__isnull=True).values_list('current_class_id', flat=True)
            )
            if child_class_ids:
                qs = qs.filter(status='approved', school_class_id__in=child_class_ids)
            else:
                return qs.none()
        # admin & staff with academics.manage see all school materials

        # Optional filter params
        status_filter = self.request.query_params.get('status')
        if status_filter:
            qs = qs.filter(status=status_filter)

        school_class = self.request.query_params.get('school_class')
        if school_class:
            qs = qs.filter(school_class_id=school_class)

        subject = self.request.query_params.get('subject')
        if subject:
            qs = qs.filter(subject_id=subject)

        term_id = self.request.query_params.get('term')
        if term_id:
            qs = qs.filter(term_id=term_id)

        academic_year_id = self.request.query_params.get('academic_year')
        if academic_year_id:
            from django.db.models import Q
            qs = qs.filter(
                Q(term__academic_year_id=academic_year_id) |
                Q(school_class__academic_year_id=academic_year_id)
            )

        return qs

    def get_parser_classes(self):
        """Allow multipart (file uploads) alongside JSON."""
        from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
        return [MultiPartParser, FormParser, JSONParser]

    def perform_create(self, serializer):
        school = self.get_active_school()
        user = self.request.user
        school_class = serializer.validated_data.get('school_class')
        subject = serializer.validated_data.get('subject')
        term = serializer.validated_data.get('term')

        if school:
            if school_class and school_class.school_id != school.id:
                raise PermissionDenied("Class does not belong to your school.")
            if subject and subject.school_id != school.id:
                raise PermissionDenied("Subject does not belong to your school.")
            if term and term.academic_year and term.academic_year.school_id != school.id:
                raise PermissionDenied("Term does not belong to your school.")

        if getattr(user, 'role', None) == 'teacher':
            can_manage = hasattr(user, 'has_school_permission') and user.has_school_permission('academics.manage')
            if not can_manage and (not school_class or school_class.teacher_id != user.id):
                raise PermissionDenied("You can only upload lesson materials for your assigned class.")

        if not term:
            term_qs = Term.objects.filter(is_current=True)
            if school:
                term_qs = term_qs.filter(academic_year__school=school)
            term = term_qs.first()
        serializer.save(teacher=user, term=term)

    def perform_update(self, serializer):
        # Teachers can edit their own materials until admin approval.
        instance = self.get_object()
        user = self.request.user
        school = self.get_active_school()
        next_class = serializer.validated_data.get('school_class', instance.school_class)
        next_subject = serializer.validated_data.get('subject', instance.subject)

        if school:
            if next_class and next_class.school_id != school.id:
                raise PermissionDenied("Class does not belong to your school.")
            if next_subject and next_subject.school_id != school.id:
                raise PermissionDenied("Subject does not belong to your school.")

        if getattr(user, 'role', None) == 'teacher':
            can_manage = hasattr(user, 'has_school_permission') and user.has_school_permission('academics.manage')
            if not can_manage:
                if instance.teacher != user:
                    raise PermissionDenied("You can only edit your own materials.")
                if instance.status == 'approved':
                    raise PermissionDenied("Approved materials cannot be edited.")
                if not next_class or next_class.teacher_id != user.id:
                    raise PermissionDenied("You can only assign lesson materials to your own class.")

        from portal.media import schedule_storage_cleanup, safe_delete_storage_file
        old_file_name = instance.file.name if instance.file else ''
        storage = instance.file.storage if instance.file else None
        replacing_file = 'file' in serializer.validated_data
        try:
            with transaction.atomic():
                saved = serializer.save()
                new_file_name = saved.file.name if saved.file else ''
                if replacing_file and old_file_name and old_file_name != new_file_name:
                    schedule_storage_cleanup(storage or (saved.file.storage if saved.file else None), old_file_name)
        except Exception:
            new_file = getattr(instance, 'file', None)
            new_name = getattr(new_file, 'name', '') or ''
            if replacing_file and new_name and new_name != old_file_name:
                safe_delete_storage_file(getattr(new_file, 'storage', None) or storage, new_name)
            raise

    def perform_destroy(self, instance):
        user = self.request.user
        if getattr(user, 'role', None) == 'teacher':
            can_manage = hasattr(user, 'has_school_permission') and user.has_school_permission('academics.manage')
            if not can_manage:
                if instance.teacher != user:
                    raise PermissionDenied("You can only delete your own materials.")
                if instance.status == 'approved':
                    raise PermissionDenied("Approved materials cannot be deleted.")
        from portal.media import schedule_storage_cleanup
        old_file_name = instance.file.name if instance.file else ''
        storage = instance.file.storage if instance.file else None
        with transaction.atomic():
            instance.delete()
            if old_file_name:
                schedule_storage_cleanup(storage, old_file_name)

    @action(detail=True, methods=['get'], url_path='download')
    def download(self, request, pk=None):
        """Generate an authorized, time-limited download URL for a lesson material file."""
        from portal.media import generate_private_download_url
        instance = self.get_object()
        school_id = getattr(getattr(instance, 'school_class', None), 'school_id', None)
        try:
            payload = generate_private_download_url(
                request,
                field_file=instance.file,
                resource_type='lesson_material',
                object_id=str(instance.id),
                field_name='file',
                school_id=str(school_id) if school_id else None,
                user_id=str(request.user.id),
            )
        except FileNotFoundError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_404_NOT_FOUND)
        return Response(payload, status=status.HTTP_200_OK)

    @action(detail=True, methods=['patch'], url_path='set-status')
    def set_status(self, request, pk=None):
        """Approve or reject a submitted material (requires academics.manage)."""
        can_manage = (
            request.user.has_school_permission('academics.manage')
            if hasattr(request.user, 'has_school_permission')
            else (getattr(request.user, 'role', None) == 'admin' or request.user.is_staff)
        )
        if not can_manage:
            return Response(
                {'error': 'You do not have permission to approve or reject materials.'},
                status=status.HTTP_403_FORBIDDEN
            )
        instance = self.get_object()
        new_status = request.data.get('status')
        if new_status not in ('approved', 'rejected', 'submitted', 'draft'):
            return Response(
                {'error': 'Invalid status value.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        instance.status = new_status
        instance.save(update_fields=['status'])
        serializer = self.get_serializer(instance)
        return Response(serializer.data)


class SchoolEventViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = SchoolEvent.objects.all()
    serializer_class = SchoolEventSerializer
    permission_classes = [HasSchoolPermissionOrReadOnly]
    write_permission = 'academics.manage'
    tenant_field = 'term__academic_year__school'

    def get_queryset(self):
        queryset = super().get_queryset()
        
        # Users without academics.manage can only see published events
        user = self.request.user
        can_manage = (
            user
            and user.is_authenticated
            and (
                user.has_school_permission('academics.manage')
                if hasattr(user, 'has_school_permission')
                else user.role == 'admin'
            )
        )
        if not can_manage:
            queryset = queryset.filter(is_published=True)
        
        school = self.get_active_school()
        term_param = self.request.query_params.get('term')
        term_id = (
            resolve_term_id(term_param, school=school)
            if term_param
            else resolve_term_id('REPLACE_WITH_CURRENT_TERM_ID', school=school)
        )
        if term_id:
            queryset = queryset.filter(term_id=term_id)
                
        return queryset


# ── Grading Scale (Per-School Configurable with Default Fallback) ───────────────
from academics.services import (
    DEFAULT_GRADING_SCALE as UNIFIED_GRADING_SCALE,
    calculate_grade_for_score,
    get_grading_scale_for_school,
    validate_grading_scale,
)


def calculate_grade_backend(score, school=None):
    return calculate_grade_for_score(score, school=school)


@api_view(['GET', 'PUT', 'PATCH'])
@permission_classes([AllowAny])
def grading_scale_view(request):
    """
    GET: Returns the active school's configured grading scale (or default).
    PUT/PATCH: Updates the active school's grading scale (requires `settings.manage`).
    """
    user = getattr(request, 'user', None)
    is_auth = bool(user and getattr(user, 'is_authenticated', False))
    is_platform = is_auth and (getattr(user, 'is_platform_admin', False) or user.is_superuser)

    school = (
        user.school
        if (is_auth and not is_platform and getattr(user, 'school_id', None))
        else getattr(request, 'tenant', None)
    )

    if request.method == 'GET':
        return Response({
            'school_id': str(school.id) if school else None,
            'scale': get_grading_scale_for_school(school),
        })

    if not is_auth:
        return Response({'error': 'Authentication required.'}, status=status.HTTP_401_UNAUTHORIZED)

    can_manage = (
        user.has_school_permission('settings.manage')
        if hasattr(user, 'has_school_permission')
        else (getattr(user, 'role', None) == 'admin' or user.is_staff)
    )
    if not can_manage:
        return Response(
            {'error': 'You do not have permission to configure the grading scale.'},
            status=status.HTTP_403_FORBIDDEN,
        )

    if not school:
        return Response({'error': 'Active school context is required.'}, status=status.HTTP_400_BAD_REQUEST)

    raw_scale = request.data.get('scale', request.data.get('grading_scale'))
    if raw_scale is None:
        return Response({'error': 'scale field is required.'}, status=status.HTTP_400_BAD_REQUEST)

    normalized = validate_grading_scale(raw_scale)

    from tenants.models import SchoolSettings, DEFAULT_ENABLED_MODULES
    school_settings, _ = SchoolSettings.objects.get_or_create(
        school=school,
        defaults={'enabled_modules': list(DEFAULT_ENABLED_MODULES)},
    )
    school_settings.grading_scale = normalized
    school_settings.save(update_fields=['grading_scale', 'updated_at'])

    return Response({
        'school_id': str(school.id),
        'scale': get_grading_scale_for_school(school),
    }, status=status.HTTP_200_OK)


# ── Behavior Notes ────────────────────────────────────────────────────────────
class IsTeacherOrAdmin(BasePermission):
    """Allow teachers (own notes) and admins (all notes)."""
    def has_permission(self, request, view):
        return bool(
            request.user and
            request.user.is_authenticated and
            getattr(request.user, 'role', None) in ('teacher', 'admin')
        )


class BehaviorNoteViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = BehaviorNote.objects.select_related('student', 'teacher').all()
    serializer_class = BehaviorNoteSerializer
    permission_classes = [IsTeacherOrAdmin]
    tenant_field = 'student__school'

    def get_queryset(self):
        qs = super().get_queryset()
        student_id = self.request.query_params.get('student')
        if student_id:
            qs = qs.filter(student_id=student_id)
        # Non-admin teachers only see their own notes
        if getattr(self.request.user, 'role', None) == 'teacher':
            qs = qs.filter(teacher=self.request.user)
        return qs

    def perform_create(self, serializer):
        school = self.get_active_school()
        student = serializer.validated_data.get('student')
        if school and student and getattr(student, 'school_id', None) != school.id:
            raise PermissionDenied("Student does not belong to your school.")
        serializer.save(teacher=self.request.user)


# ── Exam Halls (Admission Enrolments) ─────────────────────────────────────────
class ExamHallViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    """CRUD for Admission Examination Halls (academics.manage write, authenticated/public read)."""
    queryset = ExamHall.objects.all()
    serializer_class = ExamHallSerializer
    permission_classes = [HasSchoolPermissionOrReadOnlyAllowAny]
    write_permission = 'academics.manage'

    @action(detail=True, methods=['post'], url_path='set-default')
    def set_default(self, request, pk=None):
        hall = self.get_object()
        hall.is_default = True
        hall.is_active = True
        hall.save()
        return Response(ExamHallSerializer(hall).data, status=status.HTTP_200_OK)


# ── Admin-Only Temporary Historical View & Per-Class Teacher History Grants ───
class ClassHistoryAccessViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    """
    Admin manages temporary historical view grants per AcademicYear, Term, and optional SchoolClass.
    Teachers can read active grants for their assigned classes.
    """
    queryset = ClassHistoryAccess.objects.select_related('academic_year', 'term', 'school_class', 'enabled_by').all()
    serializer_class = ClassHistoryAccessSerializer
    permission_classes = [HasSchoolPermissionOrReadOnly]
    write_permission = 'academics.manage'

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        role = getattr(user, 'role', None)
        if role == 'admin' or getattr(user, 'is_staff', False):
            if self.request.query_params.get('active_only') == '1':
                return qs.filter(is_active=True)
            return qs
        if role == 'teacher':
            return qs.filter(is_active=True, school_class__teacher=user)
        return qs.none()

    def perform_create(self, serializer):
        school = self.get_active_school()
        serializer.save(enabled_by=self.request.user, school=school)


class StudentClassHistoryViewSet(TenantScopedViewSetMixin, viewsets.ReadOnlyModelViewSet):
    """
    Read-only view of historical pupil class assignments across academic years.
    Strictly school-scoped and role-scoped.
    """
    queryset = StudentClassHistory.objects.select_related(
        'student', 'student__student_profile', 'school_class', 'academic_year'
    ).all()
    serializer_class = StudentClassHistorySerializer
    permission_classes = [IsAuthenticated]
    tenant_field = 'school'

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        role = getattr(user, 'role', None)
        if role == 'admin' or getattr(user, 'is_staff', False) or getattr(user, 'is_superuser', False):
            pass
        elif role == 'teacher':
            from django.db.models import Q
            qs = qs.filter(
                Q(school_class__teacher=user) | Q(student__student_profile__current_class__teacher=user)
            ).distinct()
        elif role == 'parent':
            qs = qs.filter(student__student_profile__parent=user)
        elif role == 'student':
            qs = qs.filter(student=user)
        else:
            return qs.none()

        student_id = self.request.query_params.get('student')
        if student_id:
            qs = qs.filter(student_id=student_id)
        academic_year_id = self.request.query_params.get('academic_year')
        if academic_year_id:
            qs = qs.filter(academic_year_id=academic_year_id)
        school_class_id = self.request.query_params.get('school_class')
        if school_class_id:
            qs = qs.filter(school_class_id=school_class_id)
        return qs
