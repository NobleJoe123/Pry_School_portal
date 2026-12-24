import hashlib
import hmac
import json
import logging
import uuid
from decimal import Decimal
from urllib.parse import urlparse
import requests
from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Sum, Q, Count
from django.utils import timezone
from rest_framework import viewsets, permissions, status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from tenants.mixins import TenantScopedViewSetMixin, scope_qs_by_tenant

from .models import FeeType, StudentFee, PaymentRecord, Payroll, PayrollAuditLog
from .serializers import (
    FeeTypeSerializer, StudentFeeSerializer, PaymentRecordSerializer,
    PayrollSerializer, PayrollDetailSerializer, PayrollAuditLogSerializer,
)

logger = logging.getLogger(__name__)

def _has_perm(user, perm_code):
    if not (user and getattr(user, 'is_authenticated', False)):
        return False
    if getattr(user, 'is_platform_admin', False) or getattr(user, 'is_superuser', False):
        return True
    if hasattr(user, 'has_school_permission'):
        return user.has_school_permission(perm_code)
    return getattr(user, 'role', None) == 'admin' or getattr(user, 'is_staff', False)


def can_manage_finance(user):
    return _has_perm(user, 'finance.manage')


def can_confirm_payment(user):
    return _has_perm(user, 'finance.confirm_payment')


def can_view_finance(user):
    return can_manage_finance(user) or _has_perm(user, 'finance.view')


def can_manage_payroll(user):
    return _has_perm(user, 'payroll.manage')


def can_view_payroll_analytics(user):
    return can_manage_payroll(user)


def _get_paystack_secret_key(school=None):
    if school is not None:
        school_settings = getattr(school, 'settings', None)
        tenant_key = getattr(school_settings, 'paystack_secret_key', '') if school_settings else ''
        if tenant_key:
            return tenant_key.strip()
    return (getattr(settings, 'PAYSTACK_SECRET_KEY', '') or '').strip()


def _is_safe_callback_url(callback_url, request):
    if not callback_url:
        return False
    parsed = urlparse(callback_url)
    if parsed.scheme not in ('http', 'https') or not parsed.netloc:
        return False
    allowed_hosts = {request.get_host().split(':')[0].lower()}
    frontend_host = urlparse(getattr(settings, 'FRONTEND_URL', '')).netloc.split(':')[0].lower()
    if frontend_host:
        allowed_hosts.add(frontend_host)
    for origin in getattr(settings, 'CORS_ALLOWED_ORIGINS', []):
        h = urlparse(origin).netloc.split(':')[0].lower()
        if h:
            allowed_hosts.add(h)
    return parsed.netloc.split(':')[0].lower() in allowed_hosts


def log_payroll_action(payroll, user, action, previous_value=None, updated_value=None):
    PayrollAuditLog.objects.create(
        payroll=payroll,
        user=user if getattr(user, 'is_authenticated', False) else None,
        action=action,
        previous_value=previous_value,
        updated_value=updated_value,
    )


class FeeTypeViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = FeeType.objects.all()
    serializer_class = FeeTypeSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        queryset = super().get_queryset()
        level_id = self.request.query_params.get('level')
        if level_id:
            queryset = queryset.filter(level_id=level_id)
        return queryset

    def perform_create(self, serializer):
        if not can_manage_finance(self.request.user):
            raise PermissionDenied("Only finance managers and administrators can create fee types.")
        school = self.get_active_school()
        if school:
            serializer.save(school=school)
        else:
            serializer.save()

    def perform_update(self, serializer):
        if not can_manage_finance(self.request.user):
            raise PermissionDenied("Only finance managers and administrators can update fee types.")
        serializer.save()

    def perform_destroy(self, instance):
        if not can_manage_finance(self.request.user):
            raise PermissionDenied("Only finance managers and administrators can delete fee types.")
        instance.delete()


class StudentFeeViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = StudentFee.objects.select_related('student', 'fee_type', 'term').all()
    serializer_class = StudentFeeSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        queryset = super().get_queryset()

        if user.role == 'student':
            queryset = queryset.filter(student=user)
        elif user.role == 'parent':
            queryset = queryset.filter(student__student_profile__parent=user)
        elif not (can_view_finance(user) or can_manage_finance(user)):
            return queryset.none()

        # Filters
        term_id = self.request.query_params.get('term')
        if term_id:
            queryset = queryset.filter(term_id=term_id)

        academic_year_id = self.request.query_params.get('academic_year')
        if academic_year_id:
            queryset = queryset.filter(term__academic_year_id=academic_year_id)

        fee_status = self.request.query_params.get('status')
        if fee_status:
            queryset = queryset.filter(status=fee_status)

        student_id = self.request.query_params.get('student')
        if student_id:
            queryset = queryset.filter(student_id=student_id)

        search = self.request.query_params.get('search')
        if search:
            queryset = queryset.filter(
                Q(student__first_name__icontains=search) |
                Q(student__last_name__icontains=search) |
                Q(fee_type__name__icontains=search)
            )

        return queryset

    def perform_create(self, serializer):
        if not can_manage_finance(self.request.user):
            raise PermissionDenied("Only finance managers and administrators can assign fees.")
        school = self.get_active_school()
        if school:
            serializer.save(school=school)
        else:
            serializer.save()

    def perform_update(self, serializer):
        if not can_manage_finance(self.request.user):
            raise PermissionDenied("Only finance managers and administrators can update fee records.")
        serializer.save()

    def perform_destroy(self, instance):
        if not can_manage_finance(self.request.user):
            raise PermissionDenied("Only finance managers and administrators can delete fee records.")
        instance.delete()

    @action(detail=False, methods=['get'])
    def summary(self, request):
        queryset = self.get_queryset()
        total_outstanding = queryset.filter(
            status__in=['outstanding', 'partial']
        ).aggregate(
            total=Sum('fee_type__amount')
        )['total'] or Decimal('0.00')

        total_partial_paid = queryset.filter(
            status='partial'
        ).aggregate(total=Sum('amount_paid'))['total'] or Decimal('0.00')

        total_paid = queryset.filter(
            status='paid'
        ).aggregate(total=Sum('amount_paid'))['total'] or Decimal('0.00')

        actual_paid = total_paid + total_partial_paid
        outstanding_amount = total_outstanding - total_partial_paid

        grand_total = actual_paid + outstanding_amount
        collection_rate = (float(actual_paid) / float(grand_total) * 100) if grand_total > 0 else 0

        return Response({
            'total_outstanding': round(float(outstanding_amount), 2),
            'total_paid': round(float(actual_paid), 2),
            'collection_rate': round(collection_rate, 1),
        })

    @action(detail=True, methods=['post'])
    def record_payment(self, request, pk=None):
        """Record a manual payment for a specific StudentFee (Finance Staff only)."""
        if not can_manage_finance(request.user):
            return Response(
                {'error': 'Unauthorized. Only finance managers and administrators can record manual payments. For online self-service payments, use the Pay Online checkout.'},
                status=status.HTTP_403_FORBIDDEN
            )

        student_fee = self.get_object()
        amount_raw = request.data.get('amount')
        payment_method = request.data.get('payment_method', 'cash')
        transaction_id = request.data.get('transaction_id', '').strip() or None

        if not amount_raw:
            return Response({'error': 'amount is required.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            amount = Decimal(str(amount_raw))
        except Exception:
            return Response({'error': 'Invalid amount.'}, status=status.HTTP_400_BAD_REQUEST)

        if amount <= Decimal('0'):
            return Response({'error': 'Amount must be greater than zero.'}, status=status.HTTP_400_BAD_REQUEST)

        # Idempotency check if transaction_id is provided
        if transaction_id:
            existing = PaymentRecord.objects.filter(transaction_id=transaction_id).first()
            if existing:
                return Response({
                    'message': 'Payment with this transaction reference already recorded.',
                    'payment_id': str(existing.id),
                    'student_fee': StudentFeeSerializer(existing.student_fee).data
                })

        try:
            payment = student_fee.apply_payment(
                amount=amount,
                payment_method=payment_method,
                transaction_id=transaction_id,
                received_by=request.user,
                actor=request.user
            )
        except ValueError as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)

        serializer = self.get_serializer(student_fee)
        return Response({
            'message': f'Payment of ₦{amount:,.2f} recorded successfully.',
            'payment_id': str(payment.id),
            'student_fee': serializer.data,
        })

    @action(detail=False, methods=['post'])
    def bulk_assign(self, request):
        """Bulk assign fee types to students in the active school only (Finance Staff only)."""
        if not can_manage_finance(request.user):
            return Response({'error': 'Unauthorized. Only finance managers and administrators can assign fees.'}, status=status.HTTP_403_FORBIDDEN)

        fee_type_id = request.data.get('fee_type')
        term_id = request.data.get('term')
        student_ids = request.data.get('student_ids', [])
        school = self.get_active_school()

        if not fee_type_id or not term_id:
            return Response({'error': 'fee_type and term are required.'}, status=status.HTTP_400_BAD_REQUEST)

        ft_qs = scope_qs_by_tenant(FeeType.objects.filter(id=fee_type_id), request, school, 'school')
        fee_type = ft_qs.first()
        if not fee_type:
            return Response({'error': 'Fee type not found.'}, status=status.HTTP_404_NOT_FOUND)

        from academics.models import Term
        term_qs = scope_qs_by_tenant(Term.objects.filter(id=term_id), request, school, 'academic_year__school')
        term = term_qs.first()
        if not term:
            return Response({'error': 'Term not found in this school.'}, status=status.HTTP_404_NOT_FOUND)

        from accounts.models import User
        if student_ids:
            students = User.objects.filter(id__in=student_ids, role='student')
        else:
            students = User.objects.filter(
                role='student',
                student_profile__current_class__level=fee_type.level
            )
        students = scope_qs_by_tenant(students, request, school, 'school')

        created_count = 0
        notifications = []
        try:
            from accounts.models import Notification
        except ImportError:
            Notification = None

        with transaction.atomic():
            for student in students:
                sf, created = StudentFee.objects.get_or_create(
                    student=student,
                    fee_type=fee_type,
                    term=term,
                    defaults={'school': fee_type.school, 'status': 'outstanding', 'amount_paid': Decimal('0.00')}
                )
                if created:
                    created_count += 1
                    if Notification:
                        msg = f"A new fee of ₦{fee_type.amount:,.2f} for {fee_type.name} has been assigned for this term."
                        notifications.append(
                            Notification(
                                school=fee_type.school,
                                sender=request.user,
                                recipient=student,
                                title=f"New Fee: {fee_type.name}",
                                message=msg,
                                category='finance',
                                audience='selected'
                            )
                        )
                        parent = getattr(getattr(student, 'student_profile', None), 'parent', None)
                        if parent:
                            parent_msg = f"A new fee of ₦{fee_type.amount:,.2f} for {fee_type.name} has been assigned to your child, {student.full_name}."
                            notifications.append(
                                Notification(
                                    school=fee_type.school,
                                    sender=request.user,
                                    recipient=parent,
                                    title=f"Tuition Invoice: {student.first_name}",
                                    message=parent_msg,
                                    category='finance',
                                    audience='selected'
                                )
                            )
            if notifications and Notification:
                Notification.objects.bulk_create(notifications)

        return Response({
            'message': f'Fee assigned to {created_count} student(s). {students.count() - created_count} already had this fee.'
        })

    @action(detail=False, methods=['post'], url_path='bill-student')
    def bill_student(self, request):
        """
        Directly bill a specific student/ward or all wards of a parent in the active school.
        Finance Managers & Admins only.
        """
        if not can_manage_finance(request.user):
            return Response({'error': 'Unauthorized. Only finance managers can bill students.'}, status=status.HTTP_403_FORBIDDEN)

        from accounts.models import User, Notification
        from academics.models import Term

        fee_type_id = request.data.get('fee_type')
        term_id = request.data.get('term')
        student_id = request.data.get('student')
        parent_id = request.data.get('parent')
        school = self.get_active_school()

        if not fee_type_id:
            return Response({'error': 'Fee type is required.'}, status=status.HTTP_400_BAD_REQUEST)

        ft_qs = scope_qs_by_tenant(FeeType.objects.filter(pk=fee_type_id), request, school, 'school')
        fee_type = ft_qs.first()
        if not fee_type:
            return Response({'error': 'Fee type not found.'}, status=status.HTTP_404_NOT_FOUND)

        if not term_id:
            t_qs = scope_qs_by_tenant(Term.objects.filter(is_current=True), request, school, 'academic_year__school')
            current_term = t_qs.first()
            if not current_term:
                return Response({'error': 'No active term found.'}, status=status.HTTP_400_BAD_REQUEST)
        else:
            t_qs = scope_qs_by_tenant(Term.objects.filter(pk=term_id), request, school, 'academic_year__school')
            current_term = t_qs.first()
            if not current_term:
                return Response({'error': 'Term not found.'}, status=status.HTTP_404_NOT_FOUND)

        target_qs = scope_qs_by_tenant(User.objects.filter(role='student'), request, school, 'school')
        target_students = []
        if student_id:
            target_students = list(target_qs.filter(pk=student_id))
        elif parent_id:
            target_students = list(target_qs.filter(student_profile__parent_id=parent_id))

        if not target_students:
            return Response({'error': 'No student found to bill.'}, status=status.HTTP_400_BAD_REQUEST)

        billed_count = 0
        already_billed_count = 0
        notifications = []
        with transaction.atomic():
            for s in target_students:
                sf, created = StudentFee.objects.get_or_create(
                    student=s,
                    fee_type=fee_type,
                    term=current_term,
                    defaults={'school': fee_type.school, 'status': 'outstanding', 'amount_paid': Decimal('0.00')}
                )
                if created:
                    billed_count += 1
                    parent = getattr(getattr(s, 'student_profile', None), 'parent', None)
                    if parent:
                        notifications.append(
                            Notification(
                                school=fee_type.school,
                                sender=request.user,
                                recipient=parent,
                                title=f"Tuition Invoice: {s.first_name}",
                                message=f"A fee invoice of ₦{fee_type.amount:,.2f} ({fee_type.name} - {current_term.name}) has been issued for {s.full_name}.",
                                category='finance',
                                audience='selected'
                            )
                        )
                    notifications.append(
                        Notification(
                            school=fee_type.school,
                            sender=request.user,
                            recipient=s,
                            title=f"New Fee: {fee_type.name}",
                            message=f"A new fee of ₦{fee_type.amount:,.2f} for {fee_type.name} has been assigned for {current_term.name}.",
                            category='finance',
                            audience='selected'
                        )
                    )
                else:
                    already_billed_count += 1

            if notifications:
                Notification.objects.bulk_create(notifications)

        msg = f"Successfully billed {billed_count} pupil(s)."
        if already_billed_count > 0:
            msg += f" ({already_billed_count} already had this fee assigned)."

        return Response({
            'message': msg,
            'billed_count': billed_count,
            'already_billed_count': already_billed_count
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'])
    def student_directory(self, request):
        """
        Admin-only: Pupil directory with billing status per student.

        Returns every student (active) with:
          - fee_count / fees_outstanding / fees_paid / total_fee_amount
          - billing_status: 'unbilled' | 'outstanding' | 'partial' | 'paid' | 'mixed'
          - parent_linked: bool (False means no parent account linked)
          - parent_name: str | null

        Query params:
          ?term=<id>   – filter fees by a specific term (defaults to current term)
          ?class=<id>  – filter by school class
          ?search=<q>  – name / admission number search
          ?billing_status=unbilled|outstanding|partial|paid  – filter by billing status
          ?parent_linked=true|false  – filter by parent linkage
        """
        if not can_view_finance(request.user):
            return Response(
                {'error': 'Only finance staff can view the student directory.'},
                status=status.HTTP_403_FORBIDDEN
            )

        from accounts.models import User as UserModel
        from academics.models import Term
        school = self.get_active_school()

        students = scope_qs_by_tenant(
            UserModel.objects.filter(role='student', is_active=True)
            .select_related('student_profile__current_class', 'student_profile__parent'),
            request, school, 'school'
        )

        # Filters
        class_id = request.query_params.get('class')
        if class_id:
            students = students.filter(student_profile__current_class_id=class_id)

        search = request.query_params.get('search')
        if search:
            students = students.filter(
                Q(first_name__icontains=search) |
                Q(last_name__icontains=search) |
                Q(student_profile__admission_number__icontains=search)
            )

        # Resolve the term to scope fee lookups
        term_id = request.query_params.get('term')
        academic_year_id = request.query_params.get('academic_year')
        if term_id:
            term_filter = {'term_id': term_id}
        elif academic_year_id:
            term_filter = {'term__academic_year_id': academic_year_id}
        else:
            t_qs = scope_qs_by_tenant(Term.objects.filter(is_current=True), request, school, 'academic_year__school')
            current_term = t_qs.first()
            term_filter = {'term': current_term} if current_term else {}

        # Bulk-fetch all relevant StudentFee rows to avoid N+1
        fee_qs = scope_qs_by_tenant(
            StudentFee.objects.filter(**term_filter), request, school, 'school'
        ) if term_filter else StudentFee.objects.none()
        fee_map: dict = {}  # student_id -> list[StudentFee]
        for sf in fee_qs.select_related('fee_type'):
            fee_map.setdefault(str(sf.student_id), []).append(sf)

        billing_status_filter = request.query_params.get('billing_status', '').lower()
        parent_linked_filter = request.query_params.get('parent_linked', '').lower()

        directory = []
        for student in students:
            profile = getattr(student, 'student_profile', None)
            parent = getattr(profile, 'parent', None)
            fees = fee_map.get(str(student.id), [])

            if not fees:
                billing_status = 'unbilled'
                total_amount = 0.0
                outstanding = 0
                paid = 0
            else:
                statuses = [f.status for f in fees]
                total_amount = float(sum(f.fee_type.amount for f in fees))
                outstanding = sum(1 for s in statuses if s in ('outstanding', 'partial'))
                paid = sum(1 for s in statuses if s == 'paid')
                if all(s == 'paid' for s in statuses):
                    billing_status = 'paid'
                elif all(s == 'outstanding' for s in statuses):
                    billing_status = 'outstanding'
                elif any(s == 'partial' for s in statuses):
                    billing_status = 'partial'
                else:
                    billing_status = 'mixed'

            parent_linked = parent is not None

            # Apply filters
            if billing_status_filter and billing_status != billing_status_filter:
                continue
            if parent_linked_filter == 'true' and not parent_linked:
                continue
            if parent_linked_filter == 'false' and parent_linked:
                continue

            photo_url = student.profile_photo.url if student.profile_photo else None
            directory.append({
                'id': str(student.id),
                'full_name': student.full_name,
                'admission_number': getattr(profile, 'admission_number', None),
                'class_name': getattr(getattr(profile, 'current_class', None), 'name', None),
                'profile_photo_url': photo_url,
                'fee_count': len(fees),
                'fees_outstanding': outstanding,
                'fees_paid': paid,
                'total_fee_amount': total_amount,
                'billing_status': billing_status,
                'parent_linked': parent_linked,
                'parent_name': parent.full_name if parent else None,
            })

        return Response(directory)

    @action(detail=True, methods=['post'])
    def initialize_paystack(self, request, pk=None):
        """Initialize Paystack payment for a specific StudentFee."""
        # Fetch directly (bypassing the scoped queryset) so that the authz check
        # always runs and returns 403 — not 404 — for unauthorized callers.
        try:
            student_fee = StudentFee.objects.select_related(
                'school__settings', 'student__student_profile__parent', 'fee_type'
            ).get(pk=pk)
        except StudentFee.DoesNotExist:
            return Response({'error': 'Fee not found.'}, status=status.HTTP_404_NOT_FOUND)

        # Authorization: explicit allow-list — only the fee's own student, their linked
        # parent, or a same-school finance manager may initiate online payment.
        user = request.user
        active_school = self.get_active_school()
        if can_manage_finance(user):
            if active_school and student_fee.school_id != active_school.id:
                return Response({'error': 'Unauthorized.'}, status=status.HTTP_403_FORBIDDEN)
        elif user.role == 'student':
            if student_fee.student_id != user.id:
                return Response({'error': 'Unauthorized.'}, status=status.HTTP_403_FORBIDDEN)
        elif user.role == 'parent':
            linked_parent = getattr(
                getattr(student_fee.student, 'student_profile', None), 'parent', None
            )
            if linked_parent is None or linked_parent.id != user.id:
                return Response({'error': 'Unauthorized.'}, status=status.HTTP_403_FORBIDDEN)
        else:
            # Teachers, proprietors, or any other role are not allowed.
            return Response({'error': 'Unauthorized.'}, status=status.HTTP_403_FORBIDDEN)

        if student_fee.status == 'paid':
            return Response({'error': 'Fee is already fully paid.'}, status=status.HTTP_400_BAD_REQUEST)

        amount_raw = request.data.get('amount')
        if not amount_raw:
            amount = student_fee.balance
        else:
            try:
                amount = Decimal(str(amount_raw))
            except Exception:
                return Response({'error': 'Invalid amount.'}, status=status.HTTP_400_BAD_REQUEST)

            if amount <= Decimal('0'):
                return Response({'error': 'Amount must be greater than zero.'}, status=status.HTTP_400_BAD_REQUEST)
            if amount > student_fee.balance:
                return Response({'error': f'Amount exceeds outstanding balance of ₦{student_fee.balance:,.2f}.'}, status=status.HTTP_400_BAD_REQUEST)

        email = getattr(request.user, 'email', None) or getattr(student_fee.student, 'email', None) or 'billing@skulify.edu'

        paystack_key = _get_paystack_secret_key(student_fee.school)
        if not paystack_key:
            return Response(
                {'error': 'Paystack payment gateway is not configured on the portal. Please contact the school administration or pay via bank transfer.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # UUID suffix prevents 1-second timestamp reference collisions
        ref = f"PSTK-{student_fee.id}-{uuid.uuid4().hex[:12].upper()}"
        headers = {
            'Authorization': f'Bearer {paystack_key}',
            'Content-Type': 'application/json',
        }

        requested_callback = request.data.get('callback_url')
        if requested_callback and _is_safe_callback_url(requested_callback, request):
            callback_url = requested_callback
        else:
            callback_url = request.build_absolute_uri('/parent/fees')
        if '?' in callback_url:
            callback_url += f"&reference={ref}"
        else:
            callback_url += f"?reference={ref}"

        # Pure Decimal kobo conversion to prevent floating-point drift
        amount_kobo = int((amount * Decimal('100')).to_integral_value())

        payload = {
            'email': email,
            'amount': amount_kobo,
            'currency': 'NGN',
            'reference': ref,
            'callback_url': callback_url,
            'metadata': {
                'student_fee_id': str(student_fee.id),
                'school_id': str(student_fee.school_id) if student_fee.school_id else '',
                'amount': str(amount),
            }
        }

        try:
            r = requests.post('https://api.paystack.co/transaction/initialize', json=payload, headers=headers, timeout=15)
            r_data = r.json()
            if r.status_code == 200 and r_data.get('status') is True:
                return Response(r_data.get('data'))
            else:
                return Response({'error': r_data.get('message', 'Failed to initialize Paystack transaction.')}, status=status.HTTP_400_BAD_REQUEST)
        except Exception:
            logger.exception("Paystack API connection error on fee %s", student_fee.id)
            return Response({'error': 'Paystack API connection error. Please try again.'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=False, methods=['post'])
    def verify_paystack(self, request):
        """Verify transaction with Paystack and record pending payment (authz & tenant scoped)."""
        reference = (request.data.get('reference') or '').strip()
        if not reference:
            return Response({'error': 'Transaction reference is required.'}, status=status.HTTP_400_BAD_REQUEST)

        user = request.user
        active_school = self.get_active_school()

        def _is_authorized_for_fee(fee):
            if can_manage_finance(user):
                return not (active_school and fee.school_id != active_school.id)
            if user.role == 'student':
                return fee.student_id == user.id
            if user.role == 'parent':
                linked_parent = getattr(getattr(fee.student, 'student_profile', None), 'parent', None)
                return linked_parent is not None and linked_parent.id == user.id
            return False

        existing_payment = PaymentRecord.objects.select_related(
            'student_fee__student__student_profile__parent', 'student_fee__fee_type', 'student_fee__term'
        ).filter(transaction_id=reference).first()
        if existing_payment:
            if not _is_authorized_for_fee(existing_payment.student_fee):
                return Response({'error': 'Unauthorized.'}, status=status.HTTP_403_FORBIDDEN)
            return Response({
                'message': 'Payment already verified.',
                'student_fee': StudentFeeSerializer(existing_payment.student_fee).data
            })

        paystack_key = _get_paystack_secret_key(active_school)
        if not paystack_key:
            return Response({'error': 'Paystack gateway is not configured. Cannot verify transactions.'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        headers = {'Authorization': f'Bearer {paystack_key}'}
        try:
            r = requests.get(f'https://api.paystack.co/transaction/verify/{reference}', headers=headers, timeout=15)
            r_data = r.json()
            if r.status_code != 200 or r_data.get('status') is not True:
                return Response({'error': r_data.get('message', 'Failed to verify transaction with Paystack.')}, status=status.HTTP_400_BAD_REQUEST)

            data = r_data.get('data') or {}
            if data.get('status') != 'success':
                return Response({'error': f"Transaction verification failed: status is {data.get('status')}"}, status=status.HTTP_400_BAD_REQUEST)

            currency = (data.get('currency') or 'NGN').upper()
            if currency != 'NGN':
                return Response({'error': f'Unsupported payment currency: {currency}.'}, status=status.HTTP_400_BAD_REQUEST)

            metadata = data.get('metadata') or {}
            # Never trust client-supplied student_fee_id fallback when metadata lacks it
            fee_id = metadata.get('student_fee_id')
            if not fee_id:
                return Response({'error': 'Student fee information missing in transaction metadata.'}, status=status.HTTP_400_BAD_REQUEST)

            try:
                student_fee = StudentFee.objects.select_related(
                    'student__student_profile__parent', 'fee_type', 'term'
                ).get(id=fee_id)
            except StudentFee.DoesNotExist:
                return Response({'error': 'Student fee not found.'}, status=status.HTTP_404_NOT_FOUND)

            if not _is_authorized_for_fee(student_fee):
                return Response({'error': 'Unauthorized.'}, status=status.HTTP_403_FORBIDDEN)

            amount = Decimal(str(data.get('amount'))) / Decimal('100')
            expected_meta_amount = metadata.get('amount')
            if expected_meta_amount is not None:
                try:
                    if amount != Decimal(str(expected_meta_amount)):
                        return Response({'error': 'Verified payment amount does not match expected amount.'}, status=status.HTTP_400_BAD_REQUEST)
                except Exception:
                    return Response({'error': 'Invalid expected amount in transaction metadata.'}, status=status.HTTP_400_BAD_REQUEST)
        except Exception:
            logger.exception("Paystack verification error for ref %s", reference)
            return Response({'error': 'Paystack API connection error. Please try again.'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        try:
            payment = student_fee.apply_payment(
                amount=amount,
                payment_method='online',
                transaction_id=reference,
                actor=None,
                is_confirmed=False,  # Gateway payments require admin confirmation
            )
        except IntegrityError:
            return Response({
                'message': 'Payment already verified.',
                'student_fee': StudentFeeSerializer(student_fee).data
            })
        except ValueError as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)

        return Response({
            'message': 'Payment recorded and pending admin confirmation. Your fee records will be updated once confirmed.',
            'payment_id': str(payment.id),
            'student_fee': StudentFeeSerializer(student_fee).data
        })


class PaymentRecordViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = PaymentRecord.objects.select_related(
        'student_fee__student', 'student_fee__fee_type', 'student_fee__term', 'received_by'
    ).all()
    serializer_class = PaymentRecordSerializer
    permission_classes = [permissions.IsAuthenticated]
    tenant_field = 'student_fee__school'

    def get_queryset(self):
        user = self.request.user
        queryset = super().get_queryset()

        if user.role == 'student':
            queryset = queryset.filter(student_fee__student=user)
        elif user.role == 'parent':
            queryset = queryset.filter(student_fee__student__student_profile__parent=user)
        elif not (can_view_finance(user) or can_manage_finance(user)):
            return queryset.none()

        student_id = self.request.query_params.get('student')
        if student_id:
            queryset = queryset.filter(student_fee__student_id=student_id)

        term_id = self.request.query_params.get('term')
        if term_id:
            queryset = queryset.filter(student_fee__term_id=term_id)

        academic_year_id = self.request.query_params.get('academic_year')
        if academic_year_id:
            queryset = queryset.filter(student_fee__term__academic_year_id=academic_year_id)

        payment_method = self.request.query_params.get('payment_method')
        if payment_method:
            queryset = queryset.filter(payment_method=payment_method)

        # Filter by confirmation status: ?confirmed=true or ?confirmed=false
        confirmed_param = self.request.query_params.get('confirmed')
        if confirmed_param is not None:
            queryset = queryset.filter(is_confirmed=(confirmed_param.lower() != 'false'))

        # Filter by rejection status: ?is_rejected=true or ?is_rejected=false
        is_rejected_param = self.request.query_params.get('is_rejected')
        if is_rejected_param is not None:
            queryset = queryset.filter(is_rejected=(is_rejected_param.lower() == 'true'))

        search = self.request.query_params.get('search')
        if search:
            queryset = queryset.filter(
                Q(student_fee__student__first_name__icontains=search) |
                Q(student_fee__student__last_name__icontains=search) |
                Q(student_fee__fee_type__name__icontains=search) |
                Q(transaction_id__icontains=search)
            )

        return queryset.order_by('-date')

    def perform_create(self, serializer):
        if not can_manage_finance(self.request.user):
            raise PermissionDenied("Only finance managers and administrators can record manual payments.")
        fee = serializer.validated_data.get('student_fee')
        active_school = self.get_active_school()
        if active_school and fee and fee.school_id != active_school.id:
            raise PermissionDenied("Fee does not belong to your school.")
        amount = serializer.validated_data.get('amount')
        payment_method = serializer.validated_data.get('payment_method', 'cash')
        transaction_id = (serializer.validated_data.get('transaction_id') or '').strip() or None

        if transaction_id and PaymentRecord.objects.filter(transaction_id=transaction_id).exists():
            raise ValidationError({'transaction_id': 'A payment with this transaction reference already exists.'})

        try:
            payment = fee.apply_payment(
                amount=amount,
                payment_method=payment_method,
                transaction_id=transaction_id,
                received_by=self.request.user,
                actor=self.request.user,
                is_confirmed=True,  # Admin-recorded payments are auto-confirmed
            )
            serializer.instance = payment
        except IntegrityError:
            raise ValidationError({'transaction_id': 'A payment with this transaction reference already exists.'})
        except ValueError as e:
            raise ValidationError({'error': str(e)})

    def perform_update(self, serializer):
        if not can_manage_finance(self.request.user):
            raise PermissionDenied("Only finance managers can modify payment records.")
        instance = self.get_object()
        immutable = {'amount', 'student_fee', 'payment_method', 'transaction_id'}
        for field in immutable:
            if field in serializer.validated_data and serializer.validated_data[field] != getattr(instance, field):
                raise ValidationError({field: 'Immutable ledger field cannot be modified. Use rejection or reversal workflows.'})
        serializer.save()

    def perform_destroy(self, instance):
        if not can_manage_finance(self.request.user):
            raise PermissionDenied("Only finance managers can delete payment records.")
        if instance.is_confirmed:
            raise ValidationError({'error': 'Confirmed payment records cannot be deleted to preserve ledger integrity.'})
        instance.delete()

    @action(detail=True, methods=['post'])
    def confirm_payment(self, request, pk=None):
        """Admin confirms a pending gateway payment, crediting the student's fee balance."""
        if not can_confirm_payment(request.user):
            return Response({'error': 'You do not have permission to confirm payments.'}, status=status.HTTP_403_FORBIDDEN)

        with transaction.atomic():
            # Acquire row-lock before the idempotency check to prevent concurrent
            # confirmations from both passing the guard and double-crediting the fee.
            locked_payment = PaymentRecord.objects.select_for_update().get(
                id=self.get_object().id
            )
            if locked_payment.is_confirmed:
                return Response({'error': 'Payment is already confirmed.'}, status=status.HTTP_400_BAD_REQUEST)
            if locked_payment.is_rejected:
                return Response({'error': 'Cannot confirm a payment that has already been rejected.'}, status=status.HTTP_400_BAD_REQUEST)

            student_fee = StudentFee.objects.select_for_update().get(id=locked_payment.student_fee_id)

            # Credit the fee balance now that admin has confirmed
            amount = locked_payment.amount
            if amount > student_fee.balance:
                return Response(
                    {'error': f'Payment amount (₦{amount:,.2f}) exceeds current fee balance (₦{student_fee.balance:,.2f}). The fee may have already been credited.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            student_fee.amount_paid += amount
            if student_fee.amount_paid >= student_fee.fee_type.amount:
                student_fee.status = 'paid'
            elif student_fee.amount_paid > Decimal('0'):
                student_fee.status = 'partial'
            student_fee.save()

            locked_payment.is_confirmed = True
            locked_payment.confirmed_by = request.user
            locked_payment.confirmed_at = timezone.now()
            locked_payment.notes = request.data.get('notes', locked_payment.notes)
            locked_payment.save()

        # Notify student and parent
        try:
            from accounts.models import Notification
            student = student_fee.student
            parent = getattr(getattr(student, 'student_profile', None), 'parent', None)
            msg = (
                f"Your online payment of ₦{amount:,.2f} for {student_fee.fee_type.name} "
                f"has been confirmed by {request.user.full_name}. New status: {student_fee.get_status_display()}."
            )
            if parent:
                Notification.objects.create(
                    sender=request.user, recipient=parent,
                    title="Payment Confirmed", message=msg,
                    category='finance', audience='selected'
                )
            Notification.objects.create(
                sender=request.user, recipient=student,
                title="Payment Confirmed", message=msg,
                category='finance', audience='selected'
            )
        except Exception as exc:
            logger.warning(f"Notification error after confirming payment {locked_payment.id}: {exc}")

        return Response({
            'message': f'Payment of ₦{amount:,.2f} confirmed successfully.',
            'payment': PaymentRecordSerializer(locked_payment).data,
            'student_fee': StudentFeeSerializer(student_fee).data,
        })

    @action(detail=True, methods=['post'])
    def reject_payment(self, request, pk=None):
        """Admin rejects a pending gateway payment. The payment record is kept for audit; the fee balance is NOT credited."""
        if not can_confirm_payment(request.user):
            return Response({'error': 'You do not have permission to reject payments.'}, status=status.HTTP_403_FORBIDDEN)

        reason = request.data.get('reason', '').strip()
        if not reason:
            return Response({'error': 'A rejection reason is required.'}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            locked_payment = PaymentRecord.objects.select_for_update().get(
                id=self.get_object().id
            )
            if locked_payment.is_confirmed:
                return Response({'error': 'Cannot reject an already confirmed payment.'}, status=status.HTTP_400_BAD_REQUEST)
            if locked_payment.is_rejected:
                return Response({'error': 'Payment has already been rejected.'}, status=status.HTTP_400_BAD_REQUEST)

            locked_payment.is_rejected = True
            locked_payment.rejected_by = request.user
            locked_payment.rejected_at = timezone.now()
            locked_payment.notes = f"REJECTED by {request.user.full_name}: {reason}"
            locked_payment.save()

        # Notify student and parent
        try:
            from accounts.models import Notification
            student = locked_payment.student_fee.student
            parent = getattr(getattr(student, 'student_profile', None), 'parent', None)
            msg = (
                f"Your payment claim of ₦{locked_payment.amount:,.2f} for {locked_payment.student_fee.fee_type.name} "
                f"could not be confirmed. Reason: {reason}. Please contact the school finance office."
            )
            if parent:
                Notification.objects.create(
                    sender=request.user, recipient=parent,
                    title="Payment Not Confirmed", message=msg,
                    category='finance', audience='selected'
                )
            Notification.objects.create(
                sender=request.user, recipient=student,
                title="Payment Not Confirmed", message=msg,
                category='finance', audience='selected'
            )
        except Exception as exc:
            logger.warning(f"Notification error after rejecting payment {locked_payment.id}: {exc}")

        return Response({
            'message': 'Payment rejected and student/parent notified.',
            'payment_id': str(locked_payment.id),
            'notes': locked_payment.notes,
        })


class PayrollViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = Payroll.objects.select_related('teacher', 'school').all()
    serializer_class = PayrollSerializer
    permission_classes = [permissions.IsAuthenticated]
    tenant_field = 'school'

    def get_queryset(self):
        user = self.request.user
        queryset = super().get_queryset()
        if getattr(user, 'role', None) == 'teacher':
            queryset = queryset.filter(teacher=user)
        elif not can_view_payroll_analytics(user):
            return queryset.none()

        year = self.request.query_params.get('year')
        month = self.request.query_params.get('month')
        pay_status = self.request.query_params.get('status')
        role = self.request.query_params.get('role')
        department = self.request.query_params.get('department')
        employment_status = self.request.query_params.get('employment_status')
        search = self.request.query_params.get('search')

        if year:
            queryset = queryset.filter(year=year)
        if month:
            queryset = queryset.filter(month=month)
        if pay_status:
            queryset = queryset.filter(status=pay_status)
        if role:
            queryset = queryset.filter(teacher__role=role)
        if department:
            queryset = queryset.filter(department__iexact=department)
        if employment_status:
            queryset = queryset.filter(teacher__teacher_profile__employment_status=employment_status)
        if search:
            queryset = queryset.filter(
                Q(teacher__first_name__icontains=search) |
                Q(teacher__last_name__icontains=search) |
                Q(teacher__username__icontains=search) |
                Q(teacher__teacher_profile__staff_id__icontains=search)
            )

        return queryset.order_by('-year', '-month')

    def perform_create(self, serializer):
        if not can_manage_payroll(self.request.user):
            raise PermissionDenied('You do not have permission to create payroll records.')
        school = self.get_active_school()
        teacher = serializer.validated_data.get('teacher')
        payroll_school = school or getattr(teacher, 'school', None)
        payroll = serializer.save(school=payroll_school)
        log_payroll_action(payroll, self.request.user, 'payroll_created', updated_value=self.get_serializer(payroll).data)

    def perform_update(self, serializer):
        if not can_manage_payroll(self.request.user):
            raise PermissionDenied('You do not have permission to update payroll records.')
        instance = self.get_object()
        if instance.status in ('locked', 'processing', 'paid'):
            raise ValidationError({'error': f'Cannot modify a payroll record in {instance.status} state.'})
        previous = self.get_serializer(instance).data
        payroll = serializer.save()
        log_payroll_action(payroll, self.request.user, 'payroll_updated', previous, self.get_serializer(payroll).data)

    def destroy(self, request, *args, **kwargs):
        if not can_manage_payroll(request.user):
            return Response({'error': 'You do not have permission to delete payroll records.'}, status=status.HTTP_403_FORBIDDEN)
        instance = self.get_object()
        if instance.status in ('approved', 'locked', 'processing', 'paid'):
            return Response({'error': f'Cannot delete a payroll record in {instance.status} state.'}, status=status.HTTP_400_BAD_REQUEST)
        return super().destroy(request, *args, **kwargs)

    # ── Summary ───────────────────────────────────────────────────────────────

    @action(detail=False, methods=['get'])
    def summary(self, request):
        if not can_view_payroll_analytics(request.user):
            return Response({'error': 'You do not have permission to view payroll analytics.'}, status=status.HTTP_403_FORBIDDEN)

        queryset = self.get_queryset()
        now = timezone.now()
        try:
            month = int(request.query_params.get('month', now.month))
            year = int(request.query_params.get('year', now.year))
        except (TypeError, ValueError):
            return Response({'error': 'Invalid month or year parameter.'}, status=status.HTTP_400_BAD_REQUEST)
        period = queryset.filter(month=month, year=year)

        total_payroll = sum((p.net_salary for p in period), Decimal('0.00'))
        total_deductions = sum((p.total_deductions for p in period), Decimal('0.00'))
        total_allowances = sum((p.total_allowances for p in period), Decimal('0.00'))
        total_bonuses = sum((p.total_bonuses for p in period), Decimal('0.00'))
        total_basic = sum((p.basic_salary for p in period), Decimal('0.00'))
        staff_paid = period.filter(status='paid').count()
        pending = period.exclude(status__in=['paid', 'reversed', 'cancelled']).count()
        total_staff = period.count()
        completion = round((staff_paid / total_staff * 100), 1) if total_staff else 0
        due_date = period.exclude(due_date__isnull=True).order_by('due_date').values_list('due_date', flat=True).first()
        locked_count = period.filter(status='locked').count()
        approved_count = period.filter(status__in=['approved', 'locked', 'processing', 'paid']).count()

        return Response({
            'month': month,
            'year': year,
            'total_monthly_payroll': float(total_payroll),
            'total_basic_salary': float(total_basic),
            'staff_paid': staff_paid,
            'total_staff': total_staff,
            'pending_salary_payments': pending,
            'payroll_completion': completion,
            'payroll_due_date': due_date,
            'total_deductions': float(total_deductions),
            'total_bonuses': float(total_bonuses),
            'total_allowances': float(total_allowances),
            'payroll_processing_status': (
                'locked' if locked_count and locked_count == total_staff
                else 'approved' if approved_count
                else 'draft'
            ),
        })

    # ── Staff Directory ───────────────────────────────────────────────────────

    @action(detail=False, methods=['get'])
    def staff_directory(self, request):
        if not can_view_payroll_analytics(request.user):
            return Response({'error': 'You do not have permission to view payroll staff records.'}, status=status.HTTP_403_FORBIDDEN)

        from accounts.models import User
        school = self.get_active_school()
        users = User.objects.filter(role__in=['teacher', 'admin'], is_active=True).select_related('teacher_profile')
        if school:
            users = users.filter(school=school)
        role_filter = request.query_params.get('role')
        employment_type = request.query_params.get('employment_type')
        payroll_status = request.query_params.get('payroll_status')
        department = request.query_params.get('department')
        search = request.query_params.get('search')

        if role_filter:
            users = users.filter(role=role_filter)
        if employment_type:
            users = users.filter(teacher_profile__employment_status=employment_type)
        if search:
            users = users.filter(
                Q(first_name__icontains=search) |
                Q(last_name__icontains=search) |
                Q(username__icontains=search) |
                Q(teacher_profile__staff_id__icontains=search)
            )

        base_payrolls = self.get_queryset()
        target_month = request.query_params.get('month')
        target_year = request.query_params.get('year')
        if target_month and target_year:
            records = base_payrolls.filter(month=target_month, year=target_year)
            if payroll_status:
                records = records.filter(status=payroll_status)
            if department:
                records = records.filter(department__iexact=department)
            payroll_lookup = {str(p.teacher_id): p for p in records}
            if payroll_status or department:
                users = users.filter(id__in=payroll_lookup.keys())
        else:
            latest_period = base_payrolls.order_by('-year', '-month').values('year', 'month').first()
            payroll_lookup = {}
            if latest_period:
                records = base_payrolls.filter(year=latest_period['year'], month=latest_period['month'])
                if payroll_status:
                    records = records.filter(status=payroll_status)
                if department:
                    records = records.filter(department__iexact=department)
                payroll_lookup = {str(p.teacher_id): p for p in records}
                if payroll_status or department:
                    users = users.filter(id__in=payroll_lookup.keys())

        staff = []
        for user in users:
            profile = getattr(user, 'teacher_profile', None)
            record = payroll_lookup.get(str(user.id))
            photo_url = user.profile_photo.url if user.profile_photo else None
            staff.append({
                'id': user.id,
                'staff_id': getattr(profile, 'staff_id', None) or user.username,
                'full_name': user.full_name,
                'role': user.role,
                'department': record.department if record else (
                    'Teaching' if user.role == 'teacher' else 'Administration'
                ),
                'employment_status': getattr(profile, 'employment_status', None) or 'full_time',
                'salary_grade': record.salary_grade if record else None,
                'payment_status': record.status if record else 'not_generated',
                'net_salary': float(record.net_salary) if record else None,
                'basic_salary': float(record.basic_salary) if record else None,
                'profile_photo_url': photo_url,
            })

        return Response(staff)

    # ── Per-Record Actions ────────────────────────────────────────────────────

    @action(detail=True, methods=['post'])
    def preview(self, request, pk=None):
        if not can_manage_payroll(request.user):
            return Response({'error': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)
        payroll = self.get_object()
        if payroll.status != 'draft':
            return Response({'error': 'Only draft payroll can be set to preview.'}, status=status.HTTP_400_BAD_REQUEST)
        previous = {'status': payroll.status}
        payroll.status = 'preview'
        payroll.save()
        log_payroll_action(payroll, request.user, 'payroll_previewed', previous, {'status': payroll.status})
        return Response(PayrollDetailSerializer(payroll).data)

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        if not can_manage_payroll(request.user):
            return Response({'error': 'You do not have permission to approve payroll.'}, status=status.HTTP_403_FORBIDDEN)
        with transaction.atomic():
            payroll = Payroll.objects.select_for_update().get(id=self.get_object().id)
            if payroll.teacher_id == request.user.id and not (getattr(request.user, 'is_superuser', False) or getattr(request.user, 'is_platform_admin', False)):
                return Response({'error': 'You cannot approve your own payroll record.'}, status=status.HTTP_403_FORBIDDEN)
            if payroll.status not in ['draft', 'preview']:
                return Response({'error': 'Only draft or preview payroll can be approved.'}, status=status.HTTP_400_BAD_REQUEST)
            previous = {'status': payroll.status}
            payroll.status = 'approved'
            payroll.approved_by = request.user
            payroll.approved_at = timezone.now()
            payroll.save()
        log_payroll_action(payroll, request.user, 'payroll_approved', previous, {'status': payroll.status})
        self._notify_staff(payroll, 'Payroll Processed', f'Your payroll for {payroll.month}/{payroll.year} has been processed.')
        return Response(self.get_serializer(payroll).data)

    @action(detail=True, methods=['post'])
    def lock(self, request, pk=None):
        if not can_manage_payroll(request.user):
            return Response({'error': 'You do not have permission to lock payroll.'}, status=status.HTTP_403_FORBIDDEN)
        with transaction.atomic():
            payroll = Payroll.objects.select_for_update().get(id=self.get_object().id)
            if payroll.status not in ['approved', 'processing']:
                return Response({'error': 'Approve payroll before locking it.'}, status=status.HTTP_400_BAD_REQUEST)
            previous = {'status': payroll.status}
            payroll.status = 'locked'
            payroll.locked_at = timezone.now()
            payroll.save()
        log_payroll_action(payroll, request.user, 'payroll_locked', previous, {'status': payroll.status})
        return Response(self.get_serializer(payroll).data)

    @action(detail=True, methods=['post'])
    def mark_paid(self, request, pk=None):
        if not can_manage_payroll(request.user):
            return Response({'error': 'You do not have permission to process payroll payments.'}, status=status.HTTP_403_FORBIDDEN)
        with transaction.atomic():
            payroll = Payroll.objects.select_for_update().get(id=self.get_object().id)
            if payroll.status == 'paid':
                return Response({'error': 'Payroll is already marked as paid.'}, status=status.HTTP_400_BAD_REQUEST)
            if payroll.status not in ['approved', 'locked', 'processing']:
                return Response({'error': 'Payroll must be approved or locked before marking as paid.'}, status=status.HTTP_400_BAD_REQUEST)
            previous = {'status': payroll.status, 'payment_date': str(payroll.payment_date), 'payment_reference': payroll.payment_reference}
            payroll.status = 'paid'
            payroll.payment_date = timezone.now().date()
            payroll.payment_reference = (
                request.data.get('payment_reference') or
                payroll.payment_reference or
                f"PAY-{payroll.year}{payroll.month:02d}-{str(payroll.id)[:8].upper()}"
            )
            payroll.payment_method = request.data.get('payment_method', payroll.payment_method)
            payroll.save()
        log_payroll_action(payroll, request.user, 'salary_payment_processed', previous, {
            'status': payroll.status,
            'payment_date': str(payroll.payment_date),
            'payment_reference': payroll.payment_reference,
        })
        self._notify_staff(
            payroll, 'Salary Paid',
            f'Your salary of ₦{float(payroll.net_salary):,.2f} for {payroll.month}/{payroll.year} has been paid. '
            f'Reference: {payroll.payment_reference}. A payslip is now available in your portal.'
        )
        return Response({'message': 'Payroll marked as paid.', 'payment_date': str(payroll.payment_date), 'payment_reference': payroll.payment_reference})

    @action(detail=True, methods=['post'])
    def reverse(self, request, pk=None):
        if not can_manage_payroll(request.user):
            return Response({'error': 'You do not have permission to reverse payroll.'}, status=status.HTTP_403_FORBIDDEN)
        with transaction.atomic():
            payroll = Payroll.objects.select_for_update().get(id=self.get_object().id)
            if payroll.status not in ['paid', 'failed']:
                return Response({'error': 'Only paid or failed payroll can be reversed.'}, status=status.HTTP_400_BAD_REQUEST)
            previous = {'status': payroll.status, 'payment_reference': payroll.payment_reference}
            payroll.status = 'reversed'
            payroll.notes = request.data.get('reason', payroll.notes)
            payroll.save()
        log_payroll_action(payroll, request.user, 'payroll_reversed', previous, {'status': payroll.status, 'reason': payroll.notes})
        self._notify_staff(payroll, 'Payroll Adjusted', f'Your payroll for {payroll.month}/{payroll.year} has been adjusted. Please contact HR for details.')
        return Response(self.get_serializer(payroll).data)

    @action(detail=True, methods=['post'])
    def recalculate(self, request, pk=None):
        if not can_manage_payroll(request.user):
            return Response({'error': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)
        payroll = self.get_object()
        if payroll.status in ['paid', 'locked']:
            return Response({'error': 'Cannot recalculate a locked or paid payroll.'}, status=status.HTTP_400_BAD_REQUEST)

        previous = PayrollDetailSerializer(payroll).data

        salary_fields = [
            'basic_salary', 'housing_allowance', 'transport_allowance',
            'meal_allowance', 'responsibility_allowance', 'overtime', 'bonuses',
            'tax', 'pension', 'loans', 'other_deductions', 'deductions',
            'leave_adjustment', 'attendance_adjustment', 'salary_grade',
            'department', 'payment_schedule', 'due_date', 'notes',
        ]
        for field in salary_fields:
            if field in request.data:
                val = request.data[field]
                if field not in ('salary_grade', 'department', 'payment_schedule', 'due_date', 'notes') and val is not None:
                    try:
                        val = Decimal(str(val))
                    except Exception:
                        return Response({'error': f'Invalid value for {field}.'}, status=status.HTTP_400_BAD_REQUEST)
                    if val < Decimal('0'):
                        return Response({'error': f'{field} cannot be negative.'}, status=status.HTTP_400_BAD_REQUEST)
                setattr(payroll, field, val)

        payroll.save()
        log_payroll_action(payroll, request.user, 'payroll_recalculated', previous, PayrollDetailSerializer(payroll).data)
        return Response(PayrollDetailSerializer(payroll).data)

    @action(detail=True, methods=['get'])
    def payslip(self, request, pk=None):
        payroll = self.get_object()
        if request.user.role == 'teacher' and payroll.teacher_id != request.user.id:
            return Response({'error': 'You can only view your own payslips.'}, status=status.HTTP_403_FORBIDDEN)
        return Response(PayrollDetailSerializer(payroll).data)

    @action(detail=True, methods=['get'])
    def audit_logs(self, request, pk=None):
        if not can_manage_payroll(request.user):
            return Response({'error': 'You do not have permission to view payroll audit logs.'}, status=status.HTTP_403_FORBIDDEN)
        payroll = self.get_object()
        return Response(PayrollAuditLogSerializer(payroll.audit_logs.all(), many=True).data)

    # ── Bulk Operations ───────────────────────────────────────────────────────

    @action(detail=False, methods=['post'])
    def bulk_pay(self, request):
        if not can_manage_payroll(request.user):
            return Response({'error': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)
        ids = request.data.get('ids', [])
        payment_method = request.data.get('payment_method', 'bank_transfer')
        if not ids:
            return Response({'error': 'No payroll IDs provided.'}, status=status.HTTP_400_BAD_REQUEST)

        records = self.get_queryset().filter(id__in=ids, status__in=['approved', 'locked', 'processing']).select_for_update()
        paid_count = 0

        with transaction.atomic():
            for payroll in records:
                previous = {'status': payroll.status}
                payroll.status = 'paid'
                payroll.payment_date = timezone.now().date()
                payroll.payment_method = payment_method
                payroll.payment_reference = f"BULK-{payroll.year}{payroll.month:02d}-{str(payroll.id)[:8].upper()}"
                payroll.save()
                log_payroll_action(payroll, request.user, 'salary_payment_processed', previous, {'status': 'paid', 'method': payment_method})
                self._notify_staff(
                    payroll, 'Salary Paid',
                    f'Your salary of ₦{float(payroll.net_salary):,.2f} for {payroll.month}/{payroll.year} has been paid. '
                    f'Reference: {payroll.payment_reference}.'
                )
                paid_count += 1

        return Response({'message': f'{paid_count} payroll record(s) marked as paid.', 'paid_count': paid_count})

    @action(detail=False, methods=['post'])
    def bulk_approve(self, request):
        if not can_manage_payroll(request.user):
            return Response({'error': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)
        ids = request.data.get('ids', [])
        if not ids:
            return Response({'error': 'No payroll IDs provided.'}, status=status.HTTP_400_BAD_REQUEST)

        records = self.get_queryset().filter(id__in=ids, status__in=['draft', 'preview']).select_for_update()
        count = 0

        with transaction.atomic():
            for payroll in records:
                if payroll.teacher_id == request.user.id and not (getattr(request.user, 'is_superuser', False) or getattr(request.user, 'is_platform_admin', False)):
                    continue
                previous = {'status': payroll.status}
                payroll.status = 'approved'
                payroll.approved_by = request.user
                payroll.approved_at = timezone.now()
                payroll.save()
                log_payroll_action(payroll, request.user, 'payroll_approved', previous, {'status': 'approved'})
                self._notify_staff(payroll, 'Payroll Approved', f'Your payroll for {payroll.month}/{payroll.year} has been approved.')
                count += 1

        return Response({'message': f'{count} payroll record(s) approved.', 'approved_count': count})

    # ── My Salary (Teacher Self-Service) ──────────────────────────────────────

    @action(detail=False, methods=['get'])
    def my_salary(self, request):
        if getattr(request.user, 'role', None) != 'teacher':
            return Response({'error': 'Only teachers can access personal salary records here.'}, status=status.HTTP_403_FORBIDDEN)
        records = Payroll.objects.filter(teacher=request.user).order_by('-year', '-month')
        latest = records.first()
        paid_records = records.filter(status='paid')
        return Response({
            'current_salary_status': latest.status if latest else 'not_generated',
            'last_salary_payment': PayrollDetailSerializer(paid_records.first()).data if paid_records.exists() else None,
            'current_payslip': PayrollDetailSerializer(latest).data if latest else None,
            'payroll_history': PayrollSerializer(records, many=True).data,
        })

    # ── Generate Monthly ──────────────────────────────────────────────────────

    @action(detail=False, methods=['post'])
    def generate_monthly(self, request):
        if not can_manage_payroll(request.user):
            return Response({'error': 'You do not have permission to generate payroll.'}, status=status.HTTP_403_FORBIDDEN)
        month = request.data.get('month', timezone.now().month)
        year = request.data.get('year', timezone.now().year)
        due_date = request.data.get('due_date')
        include_admin = request.data.get('include_admin', False)

        from accounts.models import User
        school = self.get_active_school()
        role_filter = ['teacher']
        if include_admin:
            role_filter.append('admin')
        staff = User.objects.filter(role__in=role_filter, is_active=True)
        if school:
            staff = staff.filter(school=school)

        created_count = 0
        skipped_count = 0

        with transaction.atomic():
            for member in staff:
                salary = Decimal('0.00')
                if hasattr(member, 'teacher_profile') and member.teacher_profile.monthly_salary:
                    salary = member.teacher_profile.monthly_salary

                payroll_obj, created = Payroll.objects.get_or_create(
                    teacher=member,
                    month=month,
                    year=year,
                    defaults={
                        'school': school or getattr(member, 'school', None),
                        'basic_salary': salary or Decimal('50000.00'),
                        'bonuses': 0,
                        'deductions': 0,
                        'status': 'draft',
                        'department': request.data.get('department') or (
                            'Teaching' if member.role == 'teacher' else 'Administration'
                        ),
                        'salary_grade': request.data.get('salary_grade') or None,
                        'due_date': due_date or None,
                    }
                )
                if created:
                    created_count += 1
                    log_payroll_action(payroll_obj, request.user, 'payroll_generation', updated_value={'month': month, 'year': year})
                else:
                    skipped_count += 1

        return Response({
            'message': f'Generated payroll for {created_count} staff member(s). {skipped_count} already existed.',
            'created': created_count,
            'skipped': skipped_count,
        })

    # ── Reports ───────────────────────────────────────────────────────────────

    @action(detail=False, methods=['get'])
    def reports(self, request):
        if not can_view_payroll_analytics(request.user):
            return Response({'error': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)

        now = timezone.now()
        try:
            month = int(request.query_params.get('month', now.month))
            year = int(request.query_params.get('year', now.year))
        except (TypeError, ValueError):
            return Response({'error': 'Invalid month or year parameter.'}, status=status.HTTP_400_BAD_REQUEST)
        report_type = request.query_params.get('type', 'monthly_summary')

        records = self.get_queryset().filter(month=month, year=year)

        if report_type == 'monthly_summary':
            total_basic = sum(r.basic_salary for r in records)
            total_allowances = sum(r.total_allowances for r in records)
            total_bonuses = sum(r.total_bonuses for r in records)
            total_deductions = sum(r.total_deductions for r in records)
            total_tax = sum(r.tax for r in records)
            total_pension = sum(r.pension for r in records)
            total_net = sum(r.net_salary for r in records)
            return Response({
                'report_type': report_type,
                'month': month,
                'year': year,
                'total_staff': records.count(),
                'staff_paid': records.filter(status='paid').count(),
                'total_basic_salary': float(total_basic),
                'total_allowances': float(total_allowances),
                'total_bonuses': float(total_bonuses),
                'total_deductions': float(total_deductions),
                'total_tax': float(total_tax),
                'total_pension': float(total_pension),
                'total_net_salary': float(total_net),
            })

        elif report_type == 'salary_register':
            data = []
            for r in records.order_by('teacher__last_name'):
                profile = getattr(r.teacher, 'teacher_profile', None)
                data.append({
                    'staff_id': getattr(profile, 'staff_id', r.teacher.username),
                    'full_name': r.teacher.full_name,
                    'role': r.teacher.role,
                    'department': r.department or 'Teaching',
                    'basic_salary': float(r.basic_salary),
                    'total_allowances': float(r.total_allowances),
                    'bonuses': float(r.bonuses),
                    'gross_salary': float(r.gross_salary),
                    'total_deductions': float(r.total_deductions),
                    'net_salary': float(r.net_salary),
                    'status': r.status,
                    'payment_date': str(r.payment_date) if r.payment_date else None,
                    'payment_reference': r.payment_reference,
                })
            return Response({'report_type': report_type, 'month': month, 'year': year, 'records': data})

        elif report_type == 'deduction_report':
            data = []
            for r in records.order_by('teacher__last_name'):
                profile = getattr(r.teacher, 'teacher_profile', None)
                data.append({
                    'staff_id': getattr(profile, 'staff_id', r.teacher.username),
                    'full_name': r.teacher.full_name,
                    'tax': float(r.tax),
                    'pension': float(r.pension),
                    'loans': float(r.loans),
                    'other_deductions': float(r.other_deductions),
                    'leave_adjustment': float(r.leave_adjustment),
                    'attendance_adjustment': float(r.attendance_adjustment),
                    'total_deductions': float(r.total_deductions),
                })
            return Response({'report_type': report_type, 'month': month, 'year': year, 'records': data})

        elif report_type == 'allowance_report':
            data = []
            for r in records.order_by('teacher__last_name'):
                profile = getattr(r.teacher, 'teacher_profile', None)
                data.append({
                    'staff_id': getattr(profile, 'staff_id', r.teacher.username),
                    'full_name': r.teacher.full_name,
                    'housing_allowance': float(r.housing_allowance),
                    'transport_allowance': float(r.transport_allowance),
                    'meal_allowance': float(r.meal_allowance),
                    'responsibility_allowance': float(r.responsibility_allowance),
                    'overtime': float(r.overtime),
                    'total_allowances': float(r.total_allowances),
                })
            return Response({'report_type': report_type, 'month': month, 'year': year, 'records': data})

        return Response({'error': f'Unknown report type: {report_type}'}, status=status.HTTP_400_BAD_REQUEST)

    # ── Helpers ───────────────────────────────────────────────────────────────

    def _notify_staff(self, payroll, title, message):
        try:
            from accounts.models import Notification
            Notification.objects.create(
                sender=self.request.user,
                recipient=payroll.teacher,
                title=title,
                message=message,
                category='finance',
                audience='selected'
            )
        except Exception as exc:
            logger.warning(f"Error sending payroll notification to {payroll.teacher_id}: {exc}")


class PaystackWebhookView(APIView):
    """
    POST /api/finance/paystack/webhook/
    Server-to-server Paystack webhook for asynchronous payment confirmation.
    Verifies X-Paystack-Signature (HMAC-SHA512) and idempotently records `charge.success`.
    """
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        paystack_key = getattr(settings, 'PAYSTACK_SECRET_KEY', '')
        if not paystack_key:
            return Response({'error': 'Paystack gateway is not configured.'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        signature = request.META.get('HTTP_X_PAYSTACK_SIGNATURE', '')
        if not signature:
            return Response({'error': 'Missing Paystack signature.'}, status=status.HTTP_401_UNAUTHORIZED)

        raw_body = request.body
        expected_sig = hmac.new(
            paystack_key.encode('utf-8'),
            raw_body,
            hashlib.sha512
        ).hexdigest()

        if not hmac.compare_digest(expected_sig, signature):
            logger.warning("Paystack webhook received with invalid signature.")
            return Response({'error': 'Invalid signature.'}, status=status.HTTP_401_UNAUTHORIZED)

        try:
            payload = json.loads(raw_body.decode('utf-8'))
        except (ValueError, UnicodeDecodeError):
            return Response({'error': 'Invalid JSON payload.'}, status=status.HTTP_400_BAD_REQUEST)

        event = payload.get('event')
        if event != 'charge.success':
            return Response({'status': 'ignored', 'event': event}, status=status.HTTP_200_OK)

        data = payload.get('data') or {}
        if data.get('status') != 'success':
            return Response({'status': 'ignored', 'reason': 'non-success charge'}, status=status.HTTP_200_OK)

        reference = (data.get('reference') or '').strip()
        if not reference:
            return Response({'error': 'Missing transaction reference.'}, status=status.HTTP_400_BAD_REQUEST)

        if PaymentRecord.objects.filter(transaction_id=reference).exists():
            return Response({'status': 'already_processed', 'reference': reference}, status=status.HTTP_200_OK)

        metadata = data.get('metadata') or {}
        fee_id = metadata.get('student_fee_id')
        if not fee_id:
            logger.warning(f"Paystack webhook missing student_fee_id in metadata for ref {reference}.")
            return Response({'error': 'Missing student_fee_id in metadata.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            student_fee = StudentFee.objects.get(id=fee_id)
        except StudentFee.DoesNotExist:
            logger.warning(f"Paystack webhook student_fee {fee_id} not found for ref {reference}.")
            return Response({'error': 'Student fee not found.'}, status=status.HTTP_404_NOT_FOUND)

        try:
            currency = (data.get('currency') or 'NGN').upper()
            if currency != 'NGN':
                logger.warning("Paystack webhook unsupported currency %s for ref %s", currency, reference)
                return Response({'status': 'ignored', 'reason': 'unsupported_currency'}, status=status.HTTP_200_OK)

            amount_kobo = data.get('amount')
            amount = Decimal(str(amount_kobo)) / Decimal('100')
            expected_meta_amount = metadata.get('amount')
            if expected_meta_amount is not None and amount != Decimal(str(expected_meta_amount)):
                logger.warning("Paystack webhook amount mismatch ref %s: got=%s expected=%s", reference, amount, expected_meta_amount)
                return Response({'status': 'ignored', 'reason': 'amount_mismatch'}, status=status.HTTP_200_OK)

            student_fee.apply_payment(
                amount=amount,
                payment_method='online',
                transaction_id=reference,
                actor=None,
                is_confirmed=False,
            )
        except IntegrityError:
            return Response({'status': 'already_processed', 'reference': reference}, status=status.HTTP_200_OK)
        except ValueError as exc:
            logger.warning("Paystack webhook skipped ref %s: %s", reference, exc)
            return Response({'status': 'ignored', 'reason': str(exc)}, status=status.HTTP_200_OK)
        except Exception as exc:
            logger.exception("Paystack webhook unexpected error ref %s", reference)
            return Response({'error': 'Internal webhook processing error.'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        return Response({'status': 'recorded', 'reference': reference}, status=status.HTTP_200_OK)
