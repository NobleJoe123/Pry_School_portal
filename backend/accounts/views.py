from rest_framework import status, generics, viewsets
from rest_framework.decorators import api_view, permission_classes, action
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated, IsAdminUser
from rest_framework.views import APIView
from rest_framework.filters import SearchFilter, OrderingFilter
from rest_framework.throttling import AnonRateThrottle, ScopedRateThrottle
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.exceptions import TokenError
from django.contrib.auth import authenticate
from django.db.models import Count, Q
from django.core.mail import send_mail
from django.conf import settings
from django.utils import timezone
from datetime import datetime, timedelta
from django.db import transaction
from .models import SupportTicket, TicketMessage, User, StudentProfile, TeacherProfile, ParentProfile, EnrollmentRequest, Notification
from .serializers import (
    SupportTicketSerializer, CreateSupportTicketSerializer, AddTicketMessageSerializer, TicketMessageSerializer,
    UserSerializer, StudentProfileSerializer,
    TeacherProfileSerializer, ParentProfileSerializer, EnrollmentRequestSerializer,
    ChangePasswordSerializer, CreateStudentSerializer, StudentDetailSerializer,
    StudentListSerializer, UpdateStudentSerializer, CreateTeacherSerializer,
    TeacherDetailSerializer, TeacherListSerializer, ParentDetailSerializer,
    UpdateTeacherSerializer, CreateParentSerializer, UpdateParentSerializer,
    NotificationSerializer, NotificationCreateSerializer
)

from .permissions import IsAdmin, IsAdminOrReadOnly
from tenants.permissions import HasSchoolPermission, HasSchoolPermissionOrReadOnly
from .tasks import dispatch_portal_email


# ── Per-endpoint throttle scopes ──────────────────────────────────────────────

class LoginThrottle(ScopedRateThrottle):
    """5 attempts / minute per IP on the login endpoint."""
    scope = 'login'


class OtpRequestThrottle(ScopedRateThrottle):
    """3 OTP request attempts / hour per IP (forgot-password)."""
    scope = 'otp_request'


class OtpVerifyThrottle(ScopedRateThrottle):
    """5 OTP verification attempts / hour per IP (reset-password)."""
    scope = 'otp_verify'


class EnrollmentThrottle(ScopedRateThrottle):
    """10 enrollment submissions / hour per IP."""
    scope = 'enrollment'

# Cookie Settings

REFRESH_COOKIE_NAME = 'refresh_token'

COOKIE_SETTINGS = {
    'httponly': True,
    'secure': not settings.DEBUG,
    'samesite': 'Lax',
    'max_age': 60 * 60 * 24 * 7, 
    'path': '/',
}

class LoginView(APIView):
    """
    POST /api/auth/login/
    Login with email, username, or admission number
    """
    permission_classes = [AllowAny]
    throttle_classes = [LoginThrottle]

    def post(self, request):
        identifier = request.data.get('identifier', request.data.get('email', '')).strip()
        password = request.data.get('password')
        
        if not identifier or not password:
            return Response(
                {'error': 'Please provide both credentials and password.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Authenticate user - try Email, then Username, then Admission Number
        user = User.objects.filter(email__iexact=identifier).first()
        
        if not user:
            user = User.objects.filter(username__iexact=identifier).first()
            
        if not user:
            # Check if it's an admission number
            user = User.objects.filter(student_profile__admission_number__iexact=identifier).first()

        is_authenticated = False
        if user and user.check_password(password):
            is_authenticated = True

        if not is_authenticated:
            enrollment = EnrollmentRequest.objects.filter(parent_email__iexact=identifier).order_by('-created_at').first()
            if enrollment:
                from django.contrib.auth.hashers import check_password
                if enrollment.password and check_password(password, enrollment.password):
                    if enrollment.status == 'pending':
                        return Response({
                            'pending_enrollment': True,
                            'status': 'pending',
                            'message': 'Your enrollment request is pending admin approval.'
                        }, status=status.HTTP_200_OK)
                    elif enrollment.status == 'denied':
                        return Response({
                            'pending_enrollment': True,
                            'status': 'denied',
                            'message': 'Your enrollment request has been denied.'
                        }, status=status.HTTP_200_OK)
            return Response(
                {'error': 'Invalid credentials.'},
                status=status.HTTP_401_UNAUTHORIZED
            )
        
        if not user.is_active:
            return Response(
                {'error': 'This account has been deactivated.'},
                status=status.HTTP_403_FORBIDDEN
            )

        portal = (request.data.get('portal') or '').strip().lower()
        is_admin_account = (
            user.role == 'admin'
            or user.is_superuser
            or user.is_staff
            or getattr(user, 'is_platform_admin', False)
        )
        if portal == 'user' and is_admin_account:
            return Response(
                {'error': 'Invalid credentials'},
                status=status.HTTP_403_FORBIDDEN
            )
        if portal == 'admin' and not is_admin_account:
            return Response(
                {'error': 'Access denied. This portal is for school administrators only.'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Generate tokens
        refresh = RefreshToken.for_user(user)
        access = str(refresh.access_token)
        
        # Update last login
        user.last_login = timezone.now()
        user.save(update_fields=['last_login'])

        # Ensure AuditLogMiddleware records the authenticated user on LOGIN
        request.user = user
        if hasattr(request, '_request'):
            request._request.user = user

        response = Response({
            'user': UserSerializer(user, context={'request': request}).data,
            'access_token': access,
            'message': 'Login successful!'
        }, status=status.HTTP_200_OK)
        
        response.set_cookie(key=REFRESH_COOKIE_NAME, value=str(refresh), **COOKIE_SETTINGS)
        return response




class LogoutView(APIView):
    """
    POST /api/auth/logout/
    Logout user by blacklisting refresh token
    """
    permission_classes = [IsAuthenticated]
    
    def post(self, request):
        refresh_token = request.COOKIES.get(REFRESH_COOKIE_NAME)
        
        try:
            if refresh_token:
                token = RefreshToken(refresh_token)
                token.blacklist()
        except TokenError:
            pass
        
        response = Response(
                {'message': 'Logout successful!'},
                status=status.HTTP_200_OK
        )
        
        response.delete_cookie(REFRESH_COOKIE_NAME, path='/', samesite='Lax')
        return response
    

class TokenRefreshCookieView(APIView):
    """
    POST /api/auth/token/refresh/
    Refresh JWT access token with proper rotation and blacklisting of the old refresh token.
    """
    permission_classes = [AllowAny]
    throttle_classes = [LoginThrottle]

    def post(self, request):
        refresh_token = request.COOKIES.get(REFRESH_COOKIE_NAME)

        if not refresh_token:
            return Response(
                {'error': 'No refresh token found. Please log in again.'},
                status=status.HTTP_401_UNAUTHORIZED
            )

        try:
            old_refresh = RefreshToken(refresh_token)
            user_id = old_refresh.get('user_id')
            user = User.objects.filter(id=user_id, is_active=True).first()
            if not user:
                raise TokenError('User not found or inactive.')

            # Blacklist the consumed refresh token so replay is impossible
            old_refresh.blacklist()

            new_refresh = RefreshToken.for_user(user)
            access = str(new_refresh.access_token)

            response = Response(
                {'access_token': access},
                status=status.HTTP_200_OK
            )
            response.set_cookie(key=REFRESH_COOKIE_NAME, value=str(new_refresh), **COOKIE_SETTINGS)
            return response

        except TokenError:
            response = Response(
                {'error': 'Refresh token is invalid or expired. Please log in again.'},
                status=status.HTTP_401_UNAUTHORIZED
            )
            response.delete_cookie(REFRESH_COOKIE_NAME, path='/', samesite='Lax')
            return response



class UserProfileView(APIView):
    """
    GET /api/auth/profile/
    Get current user profile
    """
    permission_classes = [IsAuthenticated]
    
    def get(self, request):
        user = request.user
        user_data = UserSerializer(user, context={'request': request}).data
        
        # Add role-specific profile data
        profile_data = None
        if hasattr(user, 'student_profile'):
            profile_data = StudentProfileSerializer(user.student_profile, context={'request': request}).data
        elif hasattr(user, 'teacher_profile'):
            profile_data = TeacherProfileSerializer(user.teacher_profile, context={'request': request}).data
        elif hasattr(user, 'parent_profile'):
            profile_data = ParentProfileSerializer(user.parent_profile, context={'request': request}).data
        
        return Response({
            'user': user_data,
            'profile': profile_data
        })
    
    def patch(self, request):
        """Update user profile"""
        serializer = UserSerializer(
            instance=request.user,
            data=request.data,
            partial=True,
            context={'request': request}
        )
        
        if serializer.is_valid():
            serializer.save()
            return Response({
                'user': serializer.data,
                'message': 'Profile updated successfully!'
            })
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class ChangePasswordView(APIView):
    """
    POST /api/auth/change-password/
    Change user password
    """
    permission_classes = [IsAuthenticated]
    
    def post(self, request):
        serializer = ChangePasswordSerializer(
            data=request.data,
            context={'request': request}
        )
        
        if serializer.is_valid():
            user = request.user
            user.set_password(serializer.validated_data['new_password'])
            user.save()

            # Revoke all existing refresh tokens for this user
            try:
                from rest_framework_simplejwt.token_blacklist.models import OutstandingToken, BlacklistedToken
                for tok in OutstandingToken.objects.filter(user=user):
                    BlacklistedToken.objects.get_or_create(token=tok)
            except Exception:
                pass

            return Response({
                'message': 'Password changed successfully!'
            }, status=status.HTTP_200_OK)
        
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class CompleteFirstLoginView(APIView):
    """
    POST /api/auth/complete-first-login/
    Set new username (optional for teachers, supported/recommended for parents)
    and new password on first login to complete onboarding.
    """
    permission_classes = [IsAuthenticated]
    
    def post(self, request):
        import re
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError
        
        user = request.user
        new_username = request.data.get('username')
        new_password = request.data.get('new_password')
        confirm_password = request.data.get('confirm_password')
        
        if not new_password or not confirm_password:
            return Response({'error': 'Both password fields are required.'}, status=status.HTTP_400_BAD_REQUEST)
            
        if new_password != confirm_password:
            return Response({'error': 'Passwords do not match.'}, status=status.HTTP_400_BAD_REQUEST)

        if user.role == 'parent' and (new_username is None or not str(new_username).strip()):
            return Response({'error': 'Please choose a new username.'}, status=status.HTTP_400_BAD_REQUEST)

        if new_username is not None:
            cleaned_username = str(new_username).strip()
            if len(cleaned_username) < 3:
                return Response({'error': 'Username must be at least 3 characters.'}, status=status.HTTP_400_BAD_REQUEST)
            if not re.match(r'^[A-Za-z0-9._-]+$', cleaned_username):
                return Response({'error': 'Username may only contain letters, numbers, dots, underscores, and hyphens.'}, status=status.HTTP_400_BAD_REQUEST)
            if User.objects.filter(username__iexact=cleaned_username).exclude(pk=user.pk).exists():
                return Response({'error': 'That username is already taken. Please choose another.'}, status=status.HTTP_400_BAD_REQUEST)
            user.username = cleaned_username
            
        try:
            validate_password(new_password, user=user)
        except ValidationError as e:
            return Response({'error': list(e.messages)[0]}, status=status.HTTP_400_BAD_REQUEST)
            
        user.set_password(new_password)
        user.first_login_completed = True
        user.save()
        
        return Response({
            'message': 'Account setup completed successfully!',
            'user': UserSerializer(user, context={'request': request}).data
        }, status=status.HTTP_200_OK)


class ForgotPasswordView(APIView):
    """
    POST /api/auth/forgot-password/
    Accept an email, generate a 6-digit OTP, and send it via email.
    """
    permission_classes = [AllowAny]
    throttle_classes = [OtpRequestThrottle]

    def post(self, request):
        import random
        from django.core.mail import send_mail
        from django.conf import settings as django_settings
        from .models import PasswordResetToken

        email = request.data.get('email', '').strip().lower()
        if not email:
            return Response({'error': 'Email is required.'}, status=status.HTTP_400_BAD_REQUEST)

        # Always return generic success to prevent email enumeration
        user = User.objects.filter(email__iexact=email, is_active=True).first()
        if not user:
            return Response({
                'message': 'If this email is registered, a reset code has been sent.'
            }, status=status.HTTP_200_OK)

        # Invalidate any old tokens for this user
        PasswordResetToken.objects.filter(user=user, is_used=False).update(is_used=True)

        # Generate a new 6-digit CSPRNG OTP
        import secrets
        otp = f"{secrets.randbelow(900000) + 100000}"
        PasswordResetToken.objects.create(user=user, token=otp)

        # Send email asynchronously via Celery (with synchronous fallback)
        school_name = getattr(getattr(user, 'school', None), 'name', None) or 'Skulify Academic Portal'
        dispatch_portal_email(
            subject=f'{school_name} – Password Reset Code',
            message=(
                f"Hello {user.first_name},\n\n"
                f"Your password reset code is:\n\n"
                f"  {otp}\n\n"
                f"This code is valid for 15 minutes. Do not share it with anyone.\n\n"
                f"If you did not request this, please ignore this email.\n\n"
                f"— {school_name}"
            ),
            recipient_list=[user.email],
        )

        return Response({
            'message': 'If this email is registered, a reset code has been sent.',
        }, status=status.HTTP_200_OK)


class ResetPasswordView(APIView):
    """
    POST /api/auth/reset-password/
    Body: { email, token, new_password, confirm_password }
    Validates the OTP then sets the new password.
    """
    permission_classes = [AllowAny]
    throttle_classes = [OtpVerifyThrottle]

    def post(self, request):
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError
        from .models import PasswordResetToken

        email        = request.data.get('email', '').strip().lower()
        token        = request.data.get('token', '').strip()
        new_password = request.data.get('new_password', '')
        confirm_pw   = request.data.get('confirm_password', '')

        if not all([email, token, new_password, confirm_pw]):
            return Response({'error': 'All fields are required.'}, status=status.HTTP_400_BAD_REQUEST)

        if new_password != confirm_pw:
            return Response({'error': 'Passwords do not match.'}, status=status.HTTP_400_BAD_REQUEST)

        user = User.objects.filter(email__iexact=email, is_active=True).first()
        if not user:
            return Response({'error': 'Invalid or expired reset code.'}, status=status.HTTP_400_BAD_REQUEST)

        reset_token = PasswordResetToken.objects.filter(
            user=user, is_used=False
        ).order_by('-created_at').first()

        import hmac
        if (
            not reset_token
            or not reset_token.is_valid()
            or not hmac.compare_digest(str(reset_token.token), str(token))
        ):
            return Response(
                {'error': 'Invalid or expired reset code. Please request a new one.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            validate_password(new_password, user=user)
        except ValidationError as e:
            return Response({'error': list(e.messages)[0]}, status=status.HTTP_400_BAD_REQUEST)

        user.set_password(new_password)
        user.save()
        reset_token.is_used = True
        reset_token.save(update_fields=['is_used'])

        # Revoke all existing refresh tokens for this user after password reset
        try:
            from rest_framework_simplejwt.token_blacklist.models import OutstandingToken, BlacklistedToken
            for tok in OutstandingToken.objects.filter(user=user):
                BlacklistedToken.objects.get_or_create(token=tok)
        except Exception:
            pass

        return Response({
            'message': 'Password reset successfully! You can now log in.'
        }, status=status.HTTP_200_OK)


# Simple function-based view for testing
@api_view(['GET'])
@permission_classes([AllowAny])
def health_check(request):
    """Health check endpoint"""
    return Response({'status': 'ok', 'message': 'API is running'})



# Student management Views

class StudentViewSet(viewsets.ModelViewSet):
    """
    viewses for managing students using CRUD
     list: GET /api/students/
    create: POST /api/students/
    retrieve: GET /api/students/{id}/
    update: PUT/PATCH /api/students/{id}/
    destroy: DELETE /api/students/{id}/
    """
    
    permission_classes = [IsAuthenticated, HasSchoolPermissionOrReadOnly]
    write_permission = 'students.manage'
    filter_backends = [SearchFilter, OrderingFilter]
    search_fields = ['first_name', 'last_name', 'email', 'student_profile__admission_number']
    ordering_fields = ['date_joined', 'first_name', 'last_name']
    ordering = ['-date_joined']
    
    def get_queryset(self):
        user = self.request.user
        if not user or not user.is_authenticated:
            return User.objects.none()

        queryset = User.objects.filter(role='student').select_related(
            'student_profile', 'student_profile__parent', 'student_profile__current_class'
        )

        # Strict tenant isolation when user belongs to a school
        if getattr(user, 'school_id', None) and not (getattr(user, 'is_platform_admin', False) or user.is_superuser):
            queryset = queryset.filter(school_id=user.school_id)
        elif getattr(self.request, 'tenant', None) and (
            self.request.headers.get('X-School-Slug') or self.request.GET.get('school')
        ):
            queryset = queryset.filter(school=self.request.tenant)

        if user.role == 'admin' or user.is_staff or user.is_superuser:
            pass  # Admin sees all students
        elif user.role == 'teacher':
            # Teachers only see students enrolled in classes assigned to them
            queryset = queryset.filter(student_profile__current_class__teacher=user)
        elif user.role == 'parent':
            # Parents only see their own children
            queryset = queryset.filter(student_profile__parent=user)
        elif user.role == 'student':
            # Students only see their own user/profile record
            queryset = queryset.filter(id=user.id)
        else:
            return User.objects.none()

        query_params = getattr(self.request, 'query_params', getattr(self.request, 'GET', {}))
        class_name = query_params.get('class')
        school_class_id = query_params.get('school_class')
        student_status = query_params.get('status')
        parent_id = query_params.get('parent_id')
        
        if class_name:
            queryset = queryset.filter(
                Q(student_profile__current_class__name__iexact=class_name) |
                Q(student_profile__current_class__name__istartswith=class_name)
            )
        if school_class_id: queryset = queryset.filter(student_profile__current_class_id=school_class_id)
        if student_status: queryset = queryset.filter(student_profile__status=student_status)
        if parent_id and (user.role == 'admin' or user.is_staff or user.is_superuser):
            queryset = queryset.filter(student_profile__parent_id=parent_id)
        return queryset

        
    
    def get_serializer_class(self):
        if self.action == 'create':
            return CreateStudentSerializer
        elif self.action in ['update', 'partial_update']:
            return UpdateStudentSerializer
        elif self.action == 'retrieve':
            return StudentDetailSerializer
        return StudentListSerializer
    
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        
        admission_number = user.student_profile.admission_number
        
        print("\n" + "="*50)
        print(f"NEW STUDENT CREATED: {user.full_name}")
        print(f"ADMISSION NUMBER: {admission_number}")
        if serializer.context.get('generated_password'):
            print("PASSWORD: Provided by admin")
        else:
            print("LOGIN: Disabled; managed through parent account")
        print("="*50 + "\n")
        
        return Response({
            'message': 'Student created successfully!',
            'student': UserSerializer(user, context={'request': request}).data,
            'credentials': {
                'admission_number': admission_number,
                'login_enabled': bool(serializer.context.get('generated_password'))
            }
        }, status=status.HTTP_201_CREATED)
        
    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
            
        return Response({
            'message': 'Student updated successfully!',
            'student': UserSerializer(user, context={'request': request}).data
            })
            
    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        instance.is_active = False
        instance.save()
            
        return Response({
            'message': 'Student deactivated successfully!'
            }, status=status.HTTP_200_OK)
            
    @action(detail=False, methods=['get'])
    def stats(self, request):
        """Get student statistics"""
        queryset = self.get_queryset()
        return Response({
            'total_students': queryset.count(),
            'active_students': queryset.filter(student_profile__status='active').count(),
            'by_class': list(
                queryset
                .exclude(student_profile__current_class=None)
                .values('student_profile__current_class__name')
                .annotate(count=Count('id'))
            )
        })

    @action(detail=True, methods=['post'])
    def upload_photo(self, request, pk=None):
        from portal.media import validate_image_upload, replace_model_file
        student = self.get_object()
        photo = request.FILES.get('profile_photo') or request.data.get('profile_photo')
        if not photo or not hasattr(photo, 'read'):
            return Response({'error': 'No valid profile photo provided.'}, status=status.HTTP_400_BAD_REQUEST)
        slug = getattr(getattr(student, 'school', None), 'slug', None)
        validated = validate_image_upload(photo, field_name='profile_photo', school_slug=slug)
        replace_model_file(student, 'profile_photo', validated)
        return Response({
            'message': 'Profile photo uploaded successfully!',
            'profile_photo_url': student.profile_photo.url if student.profile_photo else None
        })
    
    
# TEACHER MANAGEMENT VIEWS

def _get_active_school_for_view(request):
    user = getattr(request, 'user', None)
    if user and getattr(user, 'is_authenticated', False):
        if getattr(user, 'school_id', None) and not (getattr(user, 'is_platform_admin', False) or user.is_superuser):
            return user.school
    return getattr(request, 'tenant', None)


def _scope_users_to_school(qs, request):
    user = getattr(request, 'user', None)
    if user and getattr(user, 'school_id', None) and not (getattr(user, 'is_platform_admin', False) or user.is_superuser):
        return qs.filter(school_id=user.school_id)
    explicit_header = bool(
        request.headers.get('X-School-Slug')
        or request.headers.get('X-Tenant-Slug')
        or request.GET.get('school')
    )
    tenant = getattr(request, 'tenant', None)
    if explicit_header:
        return qs.filter(school=tenant) if tenant else qs.none()
    if tenant:
        return qs.filter(Q(school=tenant) | Q(school__isnull=True))
    return qs


class TeacherViewSet(viewsets.ModelViewSet):
    """
    ViewSet for managing teachers
    """
    permission_classes = [IsAuthenticated, HasSchoolPermissionOrReadOnly]
    write_permission = 'teachers.manage'
    filter_backends = [SearchFilter, OrderingFilter]
    search_fields = ['first_name', 'last_name', 'email', 'teacher_profile__staff_id']
    ordering_fields = ['date_joined', 'first_name', 'last_name']
    ordering = ['-date_joined']

    def get_queryset(self):
        user = self.request.user
        if not user or not user.is_authenticated:
            return User.objects.none()

        queryset = _scope_users_to_school(
            User.objects.filter(role='teacher').select_related('teacher_profile'),
            self.request,
        )

        if user.role == 'admin' or user.is_staff or user.is_superuser:
            pass  # Admin sees all teachers
        elif user.role == 'teacher':
            pass  # Teachers can see the staff directory (salaries & private contacts stripped)
        elif user.role == 'parent':
            # Parents only see teachers of classes their children attend
            queryset = queryset.filter(assigned_classes__students__parent=user).distinct()
        elif user.role == 'student':
            # Students only see teachers of the class they attend
            queryset = queryset.filter(assigned_classes__students__user=user).distinct()
        else:
            return User.objects.none()

        query_params = getattr(self.request, 'query_params', getattr(self.request, 'GET', {}))
        employment_status = query_params.get('employment_status', None)
        if employment_status:
            queryset = queryset.filter(teacher_profile__employment_status=employment_status)
        
        return queryset
    
    def get_serializer_class(self):
        if self.action == 'create':
            return CreateTeacherSerializer
        elif self.action in ['update', 'partial_update']:
            return UpdateTeacherSerializer
        elif self.action == 'retrieve':
            return TeacherDetailSerializer
        return TeacherListSerializer
    
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        
        return Response({
            'message': 'Teacher created successfully!',
            'teacher': UserSerializer(user, context={'request': request}).data
        }, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        
        return Response({
            'message': 'Teacher updated successfully!',
            'teacher': UserSerializer(user, context={'request': request}).data
        })
    
    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        instance.is_active = False
        instance.save()
        
        return Response({
            'message': 'Teacher deactivated successfully!'
        }, status=status.HTTP_200_OK)
    
    @action(detail=False, methods=['get'])
    def stats(self, request):
        """Get teacher statistics"""
        queryset = self.get_queryset()
        total = queryset.count()
        by_status = queryset.values('teacher_profile__employment_status').annotate(count=Count('id'))
        
        return Response({
            'total_teachers': total,
            'by_employment_status': list(by_status)
        })

    @action(detail=True, methods=['post'])
    def upload_photo(self, request, pk=None):
        from portal.media import validate_image_upload, replace_model_file
        teacher = self.get_object()
        photo = request.FILES.get('profile_photo') or request.data.get('profile_photo')
        if not photo or not hasattr(photo, 'read'):
            return Response({'error': 'No valid profile photo provided.'}, status=status.HTTP_400_BAD_REQUEST)
        slug = getattr(getattr(teacher, 'school', None), 'slug', None)
        validated = validate_image_upload(photo, field_name='profile_photo', school_slug=slug)
        replace_model_file(teacher, 'profile_photo', validated)
        return Response({
            'message': 'Profile photo uploaded successfully!',
            'profile_photo_url': teacher.profile_photo.url if teacher.profile_photo else None
        })


# PARENT MANAGEMENT VIEWS

class ParentViewSet(viewsets.ModelViewSet):
    """
    ViewSet for managing parents
    """
    permission_classes = [IsAuthenticated, HasSchoolPermissionOrReadOnly]
    write_permission = 'parents.manage'
    filter_backends = [SearchFilter, OrderingFilter]
    search_fields = ['first_name', 'last_name', 'email', 'phone']
    ordering = ['-date_joined']

    def get_queryset(self):
        user = self.request.user
        if not user or not user.is_authenticated:
            return User.objects.none()

        queryset = _scope_users_to_school(
            User.objects.filter(role='parent').select_related(
                'parent_profile'
            ).prefetch_related('children', 'children__user', 'children__current_class'),
            self.request,
        )

        if user.role == 'admin' or user.is_staff or user.is_superuser:
            return queryset
        elif user.role == 'teacher':
            # Teachers only see parents of students enrolled in classes taught by this teacher
            return queryset.filter(children__current_class__teacher=user).distinct()
        elif user.role == 'parent':
            # Parents only see their own profile
            return queryset.filter(id=user.id)
        elif user.role == 'student':
            # Students only see their own parents
            return queryset.filter(children__user=user).distinct()
        
        return User.objects.none()
    
    def get_serializer_class(self):
        if self.action == 'create':
            return CreateParentSerializer
        elif self.action in ['update', 'partial_update']:
            return UpdateParentSerializer
        elif self.action in ['retrieve', 'list']:
            return ParentDetailSerializer
        return UserSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        
        return Response({
            'message': 'Parent created successfully!',
            'parent': UserSerializer(user, context={'request': request}).data
        }, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        
        return Response({
            'message': 'Parent updated successfully!',
            'parent': UserSerializer(user, context={'request': request}).data
        })

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        instance.is_active = False
        instance.save()
        
        return Response({
            'message': 'Parent deactivated successfully!'
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'], permission_classes=[IsAuthenticated], url_path='link_students')
    def link_students(self, request, pk=None):
        return self._do_link_students(request, pk)

    @action(detail=True, methods=['post'], permission_classes=[IsAuthenticated], url_path='link-students')
    def link_students_detail(self, request, pk=None):
        return self._do_link_students(request, pk)

    def _do_link_students(self, request, pk=None):
        admission_numbers = request.data.get('admission_numbers', [])
        if isinstance(admission_numbers, str):
            import json
            try:
                admission_numbers = json.loads(admission_numbers)
            except Exception:
                admission_numbers = [a.strip() for a in admission_numbers.split(',') if a.strip()]
        if not isinstance(admission_numbers, (list, tuple)):
            admission_numbers = [admission_numbers]

        if not admission_numbers:
            return Response({'error': 'No admission numbers provided'}, status=status.HTTP_400_BAD_REQUEST)
        
        user = request.user
        active_school = _get_active_school_for_view(request)
        from tenants.mixins import scope_qs_by_tenant
        target_id = pk or request.data.get('parent_id')
        can_manage_parents = (
            user.has_school_permission('parents.manage')
            if hasattr(user, 'has_school_permission')
            else (user.role == 'admin' or user.is_staff or user.is_superuser)
        )
        if target_id and can_manage_parents:
            parent_qs = User.objects.filter(id=target_id, role='parent')
            if active_school:
                parent_qs = scope_qs_by_tenant(parent_qs, request, active_school, 'school')
            target_parent = parent_qs.first()
            if not target_parent:
                return Response({'error': 'Parent user not found'}, status=status.HTTP_404_NOT_FOUND)
        elif user.role == 'parent':
            target_parent = user
        elif can_manage_parents:
            return Response({'error': 'parent_id is required for admin linking.'}, status=status.HTTP_400_BAD_REQUEST)
        else:
            return Response({'error': 'You do not have permission to link students for this parent.'}, status=status.HTTP_403_FORBIDDEN)
            
        linked_count = 0
        billed_fees_count = 0
        not_found = []
        rejected = []
        linking_pin = str(request.data.get('linking_pin', '')).strip().upper()

        if user.role == 'parent' and not linking_pin:
            return Response(
                {'error': 'A valid Linking PIN is required to link a pupil to your account.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        import hmac
        from finance.services import bill_student_for_active_term
        for adm in admission_numbers:
            try:
                sp_qs = StudentProfile.objects.filter(admission_number__iexact=adm)
                if active_school:
                    sp_qs = scope_qs_by_tenant(sp_qs, request, active_school, 'user__school')
                student_profile = sp_qs.get()
                if user.role == 'parent':
                    if student_profile.parent_id and student_profile.parent_id != target_parent.id:
                        rejected.append({'admission_number': adm, 'reason': 'Already linked to another parent account.'})
                        continue
                    expected_pin = (student_profile.linking_pin or '').strip().upper()
                    if not expected_pin or not hmac.compare_digest(linking_pin, expected_pin):
                        rejected.append({'admission_number': adm, 'reason': 'Invalid Linking PIN.'})
                        continue
                student_profile.parent = target_parent
                student_profile.save()
                linked_count += 1
                billed_fees_count += bill_student_for_active_term(student_profile.user, actor=request.user)
            except StudentProfile.DoesNotExist:
                not_found.append(adm)

        if user.role == 'parent' and linked_count == 0:
            error_msg = rejected[0]['reason'] if rejected else 'Student not found with that admission number.'
            err_status = status.HTTP_403_FORBIDDEN if rejected else status.HTTP_404_NOT_FOUND
            return Response({'error': error_msg, 'rejected': rejected, 'not_found': not_found}, status=err_status)

        return Response({
            'message': f'Successfully linked {linked_count} student(s) ({billed_fees_count} fee invoices generated).',
            'not_found': not_found,
            'rejected': rejected,
            'billed_fees_count': billed_fees_count
        })

    @action(detail=True, methods=['post'])
    def upload_photo(self, request, pk=None):
        from portal.media import validate_image_upload, replace_model_file
        parent = self.get_object()
        photo = request.FILES.get('profile_photo') or request.data.get('profile_photo')
        if not photo or not hasattr(photo, 'read'):
            return Response({'error': 'No valid profile photo provided.'}, status=status.HTTP_400_BAD_REQUEST)
        slug = getattr(getattr(parent, 'school', None), 'slug', None)
        validated = validate_image_upload(photo, field_name='profile_photo', school_slug=slug)
        replace_model_file(parent, 'profile_photo', validated)
        return Response({
            'message': 'Profile photo uploaded successfully!',
            'profile_photo_url': parent.profile_photo.url if parent.profile_photo else None
        })

    @action(detail=True, methods=['get'], permission_classes=[IsAuthenticated], url_path='id-document')
    def id_document(self, request, pk=None):
        """Generate an authorized, time-limited download URL for a parent's ID / birth certificate."""
        from portal.media import generate_private_download_url
        parent = self.get_object()
        user = request.user
        is_owner = (user.id == parent.id)
        can_view_docs = (
            getattr(user, 'is_platform_admin', False)
            or user.is_superuser
            or (
                hasattr(user, 'has_school_permission')
                and (user.has_school_permission('parents.manage') or user.has_school_permission('enrollments.approve'))
            )
        )
        if not (is_owner or can_view_docs):
            return Response({'error': 'You do not have permission to access this document.'}, status=status.HTTP_403_FORBIDDEN)

        profile = getattr(parent, 'parent_profile', None)
        if not profile or not profile.id_document:
            return Response({'error': 'No ID document on file.'}, status=status.HTTP_404_NOT_FOUND)
        try:
            payload = generate_private_download_url(
                request,
                field_file=profile.id_document,
                resource_type='parent_profile',
                object_id=str(parent.id),
                field_name='id_document',
                school_id=str(parent.school_id) if parent.school_id else None,
                user_id=str(user.id),
            )
        except FileNotFoundError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_404_NOT_FOUND)
        return Response(payload, status=status.HTTP_200_OK)


# DASHBOARD VIEWS

@api_view(['GET'])
@permission_classes([IsAuthenticated, IsAdmin])
def dashboard_stats(request):
    """
    GET /api/dashboard/stats/
    Primary School Operations Center – tenant-scoped stats for admin dashboard
    """
    from academics.models import SchoolClass, Term
    from django.db.models import Sum, Q

    today = timezone.now().date()
    school = _get_active_school_for_view(request)
    user_scope = {'school': school} if school else {}
    sp_scope = {'user__school': school} if school else {}
    class_scope = {'school': school} if school else {}
    enrol_scope = {'school': school} if school else {}

    # ── Core Counts ─────────────────────────────────────────────────────────
    total_pupils = User.objects.filter(role='student', is_active=True, **user_scope).count()
    total_teachers = User.objects.filter(role='teacher', is_active=True, **user_scope).count()
    total_parents = User.objects.filter(role='parent', is_active=True, **user_scope).count()

    # Active classes (have at least one student assigned)
    active_classes = SchoolClass.objects.filter(**class_scope).annotate(
        pupil_count=Count('students')
    ).filter(pupil_count__gt=0).count()

    total_classes = SchoolClass.objects.filter(**class_scope).count()

    # New admissions this week
    week_ago = timezone.now() - timedelta(days=7)
    new_admissions = StudentProfile.objects.filter(
        admission_date__gte=week_ago, **sp_scope
    ).count()

    # Pending enrollment requests
    pending_enrollments = EnrollmentRequest.objects.filter(status='pending', **enrol_scope).count()

    # ── Attendance (today) ───────────────────────────────────────────────────
    try:
        from attendance.models import StudentAttendance
        todays_attendance = StudentAttendance.objects.filter(date=today, **class_scope)
        attendance_present = todays_attendance.filter(status='present').count()
        attendance_absent = todays_attendance.filter(status='absent').count()
        attendance_late = todays_attendance.filter(status='late').count()
        classes_submitted_attendance = todays_attendance.values('school_class').distinct().count()
        attendance_rate = round(
            (attendance_present / (attendance_present + attendance_absent + attendance_late)) * 100
        ) if (attendance_present + attendance_absent + attendance_late) > 0 else 0
    except Exception:
        attendance_present = attendance_absent = attendance_late = classes_submitted_attendance = attendance_rate = 0

    # ── Finance ──────────────────────────────────────────────────────────────
    try:
        from finance.models import StudentFee, PaymentRecord
        from django.db.models import F, ExpressionWrapper, DecimalField
        import logging
        logger = logging.getLogger(__name__)

        fee_base = StudentFee.objects.filter(**class_scope)
        outstanding_fees_count = fee_base.filter(status__in=['outstanding', 'partial']).count()

        # PaymentRecord.date is a DateTimeField – use __date to compare with a date object
        pay_qs = PaymentRecord.objects.filter(date__date=today)
        if school:
            pay_qs = pay_qs.filter(student_fee__school=school)
        total_collected_today = pay_qs.aggregate(total=Sum('amount'))['total'] or 0

        # balance is a @property, not a DB column.  Annotate it so the ORM can
        # include it in .values() without raising a FieldError.
        fee_defaulters = (
            fee_base
            .filter(status='outstanding')
            .select_related('student__student_profile', 'fee_type')
            .annotate(
                computed_balance=ExpressionWrapper(
                    F('fee_type__amount') - F('amount_paid'),
                    output_field=DecimalField(max_digits=12, decimal_places=2)
                )
            )
            .values(
                'student__first_name', 'student__last_name',
                'student__student_profile__admission_number',
                'student__student_profile__current_class__name',
                'fee_type__name', 'computed_balance',
            )[:10]
        )
        fee_defaulters_list = [
            {
                'name': f"{d['student__first_name']} {d['student__last_name']}",
                'admission_number': d['student__student_profile__admission_number'],
                'class_name': d['student__student_profile__current_class__name'] or 'Unassigned',
                'fee_type': d['fee_type__name'],
                'balance': float(d['computed_balance']),
            }
            for d in fee_defaulters
        ]
    except Exception:
        logger = logging.getLogger(__name__) if 'logger' not in dir() else logger
        logger.exception('dashboard_stats: finance block failed')
        outstanding_fees_count = 0
        total_collected_today = 0
        fee_defaulters_list = []

    # ── Current Term ─────────────────────────────────────────────────────────
    current_term_data = None
    try:
        term_qs = Term.objects.filter(is_current=True)
        if school:
            term_qs = term_qs.filter(academic_year__school=school)
        current_term = term_qs.select_related('academic_year').first()
        if current_term:
            current_term_data = {
                'id': str(current_term.id),
                'name': current_term.name,
                'academic_year': current_term.academic_year.name if current_term.academic_year else '',
                'start_date': str(current_term.start_date),
                'end_date': str(current_term.end_date),
            }
    except Exception:
        pass

    # ── Students by Class ────────────────────────────────────────────────────
    students_by_class = list(
        StudentProfile.objects.filter(**sp_scope).exclude(current_class=None).values('current_class__name').annotate(
            count=Count('id')
        ).order_by('current_class__name')
    )
    students_by_class_dict = {
        item['current_class__name']: item['count'] for item in students_by_class
    }

    # ── Class Overview (for operations widget) ───────────────────────────────
    classes_overview = []
    try:
        for sc in SchoolClass.objects.filter(**class_scope).select_related('level').prefetch_related('students')[:12]:
            pupil_count = sc.students.filter(status='active').count()
            teacher_name = None
            if sc.teacher_id:
                tn = User.objects.filter(id=sc.teacher_id).values_list('first_name', 'last_name').first()
                if tn:
                    teacher_name = f"{tn[0]} {tn[1]}"
            classes_overview.append({
                'id': str(sc.id),
                'name': sc.name,
                'level': sc.level.name if hasattr(sc, 'level') and sc.level else '',
                'pupil_count': pupil_count,
                'teacher_name': teacher_name,
            })
    except Exception:
        pass

    # ── Recent Activity Feed ─────────────────────────────────────────────────
    activity_feed = []
    try:
        recent_admissions = StudentProfile.objects.filter(**sp_scope).select_related('user').order_by('-admission_date')[:5]
        for sp in recent_admissions:
            activity_feed.append({
                'type': 'admission',
                'title': f"{sp.user.full_name} enrolled",
                'subtitle': sp.admission_number,
                'time': sp.admission_date.isoformat() if sp.admission_date else '',
                'color': 'emerald',
            })
        recent_enrollments = EnrollmentRequest.objects.filter(
            status='pending', **enrol_scope
        ).order_by('-created_at')[:3]
        for er in recent_enrollments:
            activity_feed.append({
                'type': 'enrollment_request',
                'title': f"Enrollment request from {er.parent_first_name} {er.parent_last_name}",
                'subtitle': f"{len(er.students_data)} pupil(s)",
                'time': er.created_at.isoformat(),
                'color': 'amber',
            })
        activity_feed.sort(key=lambda x: x['time'], reverse=True)
        activity_feed = activity_feed[:8]
    except Exception:
        pass

    return Response({
        # Summary counts
        'total_pupils': total_pupils,
        'total_teachers': total_teachers,
        'total_parents': total_parents,
        'active_classes': active_classes,
        'total_classes': total_classes,
        'new_admissions': new_admissions,
        'pending_enrollments': pending_enrollments,
        # Backwards compat aliases
        'total_students': total_pupils,
        'active_students': StudentProfile.objects.filter(status='active', **sp_scope).count(),

        # Attendance
        'attendance_today': {
            'present': attendance_present,
            'absent': attendance_absent,
            'late': attendance_late,
            'rate': attendance_rate,
            'classes_submitted': classes_submitted_attendance,
        },

        # Finance
        'finance': {
            'outstanding_fees_count': outstanding_fees_count,
            'collected_today': float(total_collected_today),
            'fee_defaulters': fee_defaulters_list,
        },

        # Academic
        'current_term': current_term_data,
        'students_by_class': students_by_class_dict,
        'classes_overview': classes_overview,

        # Activity
        'activity_feed': activity_feed,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def parent_complete_profile(request):
    """
    POST /api/auth/parent/complete-profile/
    Allows a parent user to complete their mandatory profile.
    Expects multipart/form-data with: phone, address, relationship_to_student,
    passport_photo (image), id_document (file).
    """
    user = request.user
    if user.role != 'parent':
        return Response({'error': 'Only parents can use this endpoint.'}, status=status.HTTP_403_FORBIDDEN)

    try:
        profile = user.parent_profile
    except ParentProfile.DoesNotExist:
        return Response({'error': 'Parent profile not found.'}, status=status.HTTP_404_NOT_FOUND)

    if profile.completed_profile:
        return Response({'message': 'Profile already completed.'}, status=status.HTTP_200_OK)

    # Required fields
    phone = request.data.get('phone', '').strip()
    address = request.data.get('address', '').strip()
    relationship = request.data.get('relationship_to_student', '').strip()
    passport_photo = request.FILES.get('passport_photo')
    id_document = request.FILES.get('id_document')

    errors = {}
    if not phone:
        errors['phone'] = 'Phone number is required.'
    if not address:
        errors['address'] = 'Residential address is required.'
    if not relationship:
        errors['relationship_to_student'] = 'Relationship to pupil is required.'
    if not passport_photo:
        errors['passport_photo'] = 'Passport photo is required.'
    if not id_document:
        errors['id_document'] = "Ward's Birth Certificate is required."

    # Magic-byte, dimension, and size validation (never trust browser Content-Type)
    from portal.media import validate_image_upload, validate_document_upload
    from rest_framework.exceptions import ValidationError as DRFValidationError
    MAX_FILE_SIZE = 3 * 1024 * 1024  # 3 MB
    school_slug = getattr(getattr(user, 'school', None), 'slug', None)

    if passport_photo:
        try:
            passport_photo = validate_image_upload(
                passport_photo,
                max_size_bytes=MAX_FILE_SIZE,
                field_name='passport_photo',
                school_slug=school_slug,
            )
        except DRFValidationError as exc:
            detail = exc.detail.get('passport_photo', [str(exc.detail)]) if isinstance(exc.detail, dict) else [str(exc.detail)]
            errors['passport_photo'] = str(detail[0])

    if id_document:
        try:
            id_document = validate_document_upload(
                id_document,
                max_size_bytes=MAX_FILE_SIZE,
                field_name='id_document',
                school_slug=school_slug,
            )
        except DRFValidationError as exc:
            detail = exc.detail.get('id_document', [str(exc.detail)]) if isinstance(exc.detail, dict) else [str(exc.detail)]
            errors['id_document'] = str(detail[0])

    if errors:
        return Response({'errors': errors}, status=status.HTTP_400_BAD_REQUEST)

    # Save everything atomically with orphan cleanup on failure
    from portal.media import safe_delete_storage_file
    try:
        with transaction.atomic():
            profile.relationship_to_student = relationship
            profile.passport_photo = passport_photo
            profile.id_document = id_document
            profile.completed_profile = True
            profile.save(update_fields=['relationship_to_student', 'passport_photo', 'id_document', 'completed_profile'])

            user.phone = phone
            user.address = address
            if profile.passport_photo:
                user.profile_photo = profile.passport_photo.name
            user.first_login_completed = True
            user.save(update_fields=['phone', 'address', 'profile_photo', 'first_login_completed'])
    except Exception as e:
        if profile.passport_photo and profile.passport_photo.name:
            safe_delete_storage_file(profile.passport_photo.storage, profile.passport_photo.name)
        if profile.id_document and profile.id_document.name:
            safe_delete_storage_file(profile.id_document.storage, profile.id_document.name)
        return Response({'error': f'Failed to save profile: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    # Notify admins in the same school
    try:
        from accounts.models import Notification
        admins = User.objects.filter(role='admin', is_active=True)
        if getattr(user, 'school_id', None):
            admins = admins.filter(school_id=user.school_id)
        else:
            admins = admins.filter(school__isnull=True)
        notifications = []
        for admin in admins:
            notifications.append(
                Notification(
                    school_id=user.school_id,
                    sender=user,
                    recipient=admin,
                    title="Profile Completed: Parent",
                    message=f"Parent {user.full_name} has completed their registration profile and uploaded verification documents.",
                    category='general',
                    audience='selected'
                )
            )
        if notifications:
            Notification.objects.bulk_create(notifications)
    except Exception as e:
        print(f"Error sending profile completion notification: {e}")

    return Response({
        'message': 'Profile completed successfully.',
        'completed_profile': True
    }, status=status.HTTP_200_OK)

import base64
from django.core.files.base import ContentFile

def get_file_from_base64(base64_str, filename="passport.jpg", school_slug=None):
    from portal.media import decode_and_validate_base64_image
    return decode_and_validate_base64_image(base64_str, school_slug=school_slug)

from django.contrib.auth.hashers import make_password
from rest_framework.decorators import action
from tenants.mixins import TenantScopedViewSetMixin

class EnrollmentRequestViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    queryset = EnrollmentRequest.objects.all()
    serializer_class = EnrollmentRequestSerializer
    required_permission = 'enrollments.approve'

    def get_permissions(self):
        if self.action == 'create':
            return [AllowAny()]
        return [IsAuthenticated(), HasSchoolPermission()]

    def get_throttles(self):
        if self.action == 'create':
            return [EnrollmentThrottle()]
        return super().get_throttles()

    def perform_create(self, serializer):
        # Password is now optional at submission (admin generates temporary credentials upon approval)
        raw_password = self.request.data.get('password')
        hashed_password = make_password(raw_password) if raw_password else ''

        school = getattr(self.request, 'tenant', None)
        branding = getattr(school, 'branding', None) if school else None
        school_name = school.name if school else 'Anyi Primary School'

        scheduled_exam_date = timezone.localdate() + timedelta(days=7)
        # Shift weekend exam dates to the following Monday so they follow real school days
        if scheduled_exam_date.weekday() == 5:  # Saturday
            scheduled_exam_date += timedelta(days=2)
        elif scheduled_exam_date.weekday() == 6:  # Sunday
            scheduled_exam_date += timedelta(days=1)

        exam_time = getattr(branding, 'exam_time_default', None) or '09:00 AM'
        from academics.models import ExamHall
        hall_qs = ExamHall.objects.filter(is_active=True)
        if school:
            hall_qs = hall_qs.filter(school=school)
        default_hall = hall_qs.order_by('-is_default', 'name').first()
        exam_hall = (
            default_hall.name
            if default_hall
            else (getattr(branding, 'exam_hall_default', None) or f'{school_name} Main Examination Hall (Block A)')
        )

        save_kwargs = {
            'password': hashed_password,
            'exam_date': scheduled_exam_date,
            'exam_time': exam_time,
            'exam_hall': exam_hall,
        }
        if school:
            save_kwargs['school'] = school
        enrollment = serializer.save(**save_kwargs)

        # Send Admission Enrolment Exam schedule email to parent
        try:
            pupils_list = "\n".join(
                f"- {s.get('first_name', '')} {s.get('last_name', '')} ({s.get('class', 'Proposed Class N/A')})".strip()
                for s in (enrollment.students_data or [])
            ) or "- Enrolled Pupil"
            exam_date_str = scheduled_exam_date.strftime('%A, %B %d, %Y')
            exam_email_body = (
                f"Dear {enrollment.parent_first_name} {enrollment.parent_last_name},\n\n"
                f"Thank you for submitting an enrollment application at {school_name}.\n\n"
                f"Your child/ward has been scheduled for the Admission Enrolment Exam exactly one week from registration:\n"
                f"  Exam Date: {exam_date_str}\n"
                f"  Exam Time: {exam_time}\n"
                f"  Exam Hall: {exam_hall}\n\n"
                f"Registered Pupil(s):\n{pupils_list}\n\n"
                f"After the admission exam, school administration will complete your registration and email your temporary portal username, temporary password, and login link.\n\n"
                f"Warm regards,\n{school_name} Admissions"
            )
            dispatch_portal_email(
                subject=f"Admission Enrolment Exam Schedule - {school_name}",
                message=exam_email_body,
                recipient_list=[enrollment.parent_email],
            )
        except Exception as mail_err:
            print(f"Error sending admission exam schedule email: {mail_err}")
        
        # Notify all admins of this school of the new request
        try:
            from accounts.models import User, Notification
            admins = User.objects.filter(role='admin', is_active=True)
            if school:
                admins = admins.filter(school=school)
            else:
                admins = admins.filter(school__isnull=True)
            notifications = []
            for admin in admins:
                notifications.append(
                    Notification(
                        school=school,
                        sender=None,
                        recipient=admin,
                        title="New Enrollment Request",
                        message=(
                            f"A new enrollment request has been submitted by {enrollment.parent_first_name} "
                            f"{enrollment.parent_last_name} ({enrollment.parent_email}). "
                            f"Admission Exam scheduled for {scheduled_exam_date.strftime('%b %d, %Y')} at {exam_time}."
                        ),
                        category='enrollment',
                        audience='selected'
                    )
                )
            if notifications:
                Notification.objects.bulk_create(notifications)
        except Exception as e:
            print(f"Error sending enrollment request notification: {e}")

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        enrollment = self.get_object()
        if enrollment.status != 'pending':
            return Response({'error': 'Can only approve pending requests.'}, status=400)

        # Require enrollments.approve RBAC permission if school role is assigned
        if hasattr(request.user, 'has_school_permission') and not request.user.has_school_permission('enrollments.approve'):
            return Response({'error': 'You do not have permission to approve enrollments.'}, status=status.HTTP_403_FORBIDDEN)

        if User.objects.filter(email__iexact=enrollment.parent_email).exists():
            return Response(
                {'error': f'A user account with email {enrollment.parent_email} already exists.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        import re
        import secrets
        import string

        # Generate unique temporary username and secure temporary password for parent
        base_slug = re.sub(r'[^a-z0-9]', '', f"{enrollment.parent_first_name}{enrollment.parent_last_name}".lower())[:12] or 'parent'
        temp_username = f"{base_slug}{secrets.randbelow(9000) + 1000}"
        while User.objects.filter(username__iexact=temp_username).exists():
            temp_username = f"{base_slug}{secrets.randbelow(9000) + 1000}"

        pw_alphabet = ''.join(c for c in string.ascii_letters + string.digits if c not in '0OIl1')
        temp_password = ''.join(secrets.choice(pw_alphabet) for _ in range(10))

        try:
            with transaction.atomic():
                # 1. Create Parent User with temporary credentials (must complete setup on first login)
                parent_user = User(
                    school=enrollment.school,
                    email=enrollment.parent_email,
                    username=temp_username,
                    first_name=enrollment.parent_first_name,
                    last_name=enrollment.parent_last_name,
                    phone=enrollment.parent_phone,
                    address=enrollment.parent_address,
                    role='parent',
                    first_login_completed=False,
                )
                if enrollment.parent_profile_photo:
                    parent_photo_file = get_file_from_base64(enrollment.parent_profile_photo, f"parent_{enrollment.id.hex[:6]}.jpg")
                    if parent_photo_file:
                        parent_user.profile_photo = parent_photo_file
                parent_user.set_password(temp_password)
                parent_user.save()

                # 2. Create Parent Profile
                ParentProfile.objects.create(
                    user=parent_user,
                    relationship_to_student=enrollment.relationship_to_student,
                    occupation=enrollment.employment_details
                )

                # 3. Create Students
                from academics.models import SchoolClass
                import uuid
                created_students = []
                for student_data in enrollment.students_data:
                    admission_number = f"ADM{timezone.now().year}{uuid.uuid4().hex[:6].upper()}"

                    # Use provided email and username or fallback to generated ones
                    s_email = student_data.get('email') or f"{admission_number.lower()}@school.local"
                    s_username = student_data.get('username') or admission_number.lower()

                    import datetime
                    dob_val = student_data.get('dob')
                    if isinstance(dob_val, str) and dob_val:
                        try:
                            dob_val = datetime.datetime.strptime(dob_val, '%Y-%m-%d').date()
                        except ValueError:
                            dob_val = None

                    student_user = User.objects.create_user(
                        school=enrollment.school,
                        email=s_email,
                        username=s_username,
                        password=None,
                        first_name=student_data.get('first_name'),
                        middle_name=student_data.get('middle_name', ''),
                        last_name=student_data.get('last_name'),
                        date_of_birth=dob_val,
                        address=enrollment.parent_address, # Shared address
                        role='student'
                    )
                    # Do not set student password to predictable admission number
                    student_user.set_unusable_password()

                    base64_photo = student_data.get('profile_photo')
                    if base64_photo:
                        student_photo_file = get_file_from_base64(base64_photo, f"student_{admission_number}.jpg")
                        if student_photo_file:
                            student_user.profile_photo = student_photo_file

                    student_user.save(update_fields=['password', 'profile_photo'] if base64_photo else ['password'])

                    # Find class if specified, scoped to enrollment.school
                    school_class = None
                    class_name = student_data.get('class')
                    if class_name:
                        cls_qs = SchoolClass.objects.filter(name__icontains=class_name)
                        if enrollment.school_id:
                            cls_qs = cls_qs.filter(school_id=enrollment.school_id)
                        school_class = cls_qs.first()

                    student_profile = StudentProfile.objects.create(
                        user=student_user,
                        admission_number=admission_number,
                        parent=parent_user,
                        gender=student_data.get('gender', 'M'),
                        state_of_origin=student_data.get('state_of_origin', ''),
                        place_of_birth=student_data.get('place_of_birth', ''),
                        blood_group=student_data.get('blood_group', ''),
                        emergency_contact_name=student_data.get('emergency_contact_name', ''),
                        emergency_contact_phone=student_data.get('emergency_contact_phone', ''),
                        emergency_contact_relationship=student_data.get('emergency_contact_relationship', ''),
                        medical_conditions=student_data.get('medical_conditions', ''),
                        current_class=school_class
                    )
                    if school_class:
                        from academics.services import record_student_class_history
                        record_student_class_history(student_user, school_class, status='enrolled')

                    # Auto-bill newly approved pupil for current active term
                    try:
                        from finance.services import bill_student_for_active_term
                        bill_student_for_active_term(student_user, actor=request.user)
                    except Exception as bill_err:
                        print(f"Auto-billing error for approved student {student_user.id}: {bill_err}")

                    created_students.append({
                        'admission_number': admission_number,
                        'linking_pin': student_profile.linking_pin,
                        'student_name': f"{student_data.get('first_name')} {student_data.get('last_name')}"
                    })

                enrollment.status = 'approved'
                enrollment.parent_user = parent_user
                enrollment.approval_date = timezone.now()
                enrollment.save()

                login_url = f"{getattr(settings, 'FRONTEND_URL', 'http://localhost:5173').rstrip('/')}/login"

                # Notify Parent
                try:
                    from accounts.models import Notification
                    Notification.objects.create(
                        school=enrollment.school,
                        sender=request.user,
                        recipient=parent_user,
                        title="Enrollment Approved",
                        message="Welcome! Your enrollment request has been approved. Please complete your account setup and update your username and password.",
                        category='enrollment',
                        audience='selected'
                    )
                except Exception as e:
                    print(f"Error sending enrollment approval notification: {e}")

                # Send approval email to Parent with temporary username, temporary password, and login link
                try:
                    school_name = getattr(getattr(enrollment, 'school', None), 'name', None) or 'Anyi Primary School'
                    pupil_details = "\n".join([
                        f"- {s['student_name']} (Admission No: {s['admission_number']} | Linking PIN: {s['linking_pin']})"
                        for s in created_students
                    ])
                    email_body = (
                        f"Dear {parent_user.full_name},\n\n"
                        f"Congratulations! Following the Admission Enrolment Exam, your child's enrollment has been approved and registered at {school_name}.\n\n"
                        f"Your Temporary Parent Portal Credentials:\n"
                        f"  Login Link: {login_url}\n"
                        f"  Temporary Username: {temp_username}\n"
                        f"  Temporary Password: {temp_password}\n\n"
                        f"Important: When you sign in for the first time, you will be asked to change your username and create a new password before entering your dashboard.\n\n"
                        f"Enrolled Pupils & Admission Numbers:\n"
                        f"{pupil_details}\n\n"
                        f"Pupils can also log into the student portal using their Admission Number.\n\n"
                        f"Warm regards,\n{school_name} Administration"
                    )
                    dispatch_portal_email(
                        subject=f"Enrollment Approved - {school_name} Portal Credentials",
                        message=email_body,
                        recipient_list=[parent_user.email],
                    )
                except Exception as mail_err:
                    print(f"Error sending enrollment approval email: {mail_err}")

                # Return temporary credentials for admin delivery (do not log plaintext secrets)
                return Response({
                    'message': 'Enrollment approved.',
                    'parent_email': parent_user.email,
                    'temporary_username': temp_username,
                    'temporary_password': temp_password,
                    'login_url': login_url,
                    'students': created_students
                })
        except Exception:
            import logging
            logging.getLogger(__name__).exception('Enrollment approval failed for %s', pk)
            return Response({'error': 'Failed to approve enrollment request.'}, status=500)

    @action(detail=True, methods=['post'])
    def deny(self, request, pk=None):
        enrollment = self.get_object()
        if enrollment.status != 'pending':
            return Response({'error': 'Can only deny pending requests.'}, status=400)

        enrollment.status = 'denied'
        enrollment.save()
        return Response({'message': 'Enrollment denied.'})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def parent_enrollment_status(request):
    """
    GET /api/auth/parent-enrollment-status/
    Check enrollment status for authenticated parent user
    Returns: { status: 'approved'|'pending'|'denied'|'none', linked_students_count: int }
    """
    user = request.user

    # Only parents can use this endpoint
    if user.role != 'parent':
        return Response(
            {'error': 'This endpoint is for parents only.'},
            status=status.HTTP_403_FORBIDDEN
        )

    # Check for enrollment request matching this email
    enrollment = EnrollmentRequest.objects.filter(parent_email=user.email).latest('created_at') if EnrollmentRequest.objects.filter(parent_email=user.email).exists() else None

    enrollment_status = 'none'
    if enrollment:
        enrollment_status = enrollment.status

    # Count linked students
    linked_students_count = user.children.count()

    # Check if profile is completed
    completed_profile = False
    try:
        completed_profile = user.parent_profile.completed_profile
    except ParentProfile.DoesNotExist:
        pass

    return Response({
        'status': enrollment_status,
        'linked_students_count': linked_students_count,
        'has_enrollment_request': enrollment is not None,
        'enrollment_created_at': enrollment.created_at.isoformat() if enrollment else None,
        'completed_profile': completed_profile,
    }, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_student_by_admission_number(request):
    """
    GET /api/auth/student-by-admission/?admission_number=ADM2026XXXXX&linking_pin=XXXXXX
    Get student details by admission number for confirmation display.
    Parents must supply a matching linking_pin and cannot view pupils already linked to another parent.
    """
    user = request.user
    if getattr(user, 'role', None) not in ('admin', 'parent') and not user.is_staff:
        return Response({'error': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)

    admission_number = request.query_params.get('admission_number', '').strip()
    linking_pin = request.query_params.get('linking_pin', '').strip().upper()

    if not admission_number:
        return Response(
            {'error': 'admission_number query parameter is required.'},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        active_school = _get_active_school_for_view(request)
        sp_qs = StudentProfile.objects.select_related('user', 'current_class')
        if active_school:
            sp_qs = sp_qs.filter(user__school=active_school)
        student_profile = sp_qs.get(
            admission_number__iexact=admission_number
        )

        if user.role == 'parent':
            if student_profile.parent_id and student_profile.parent_id != user.id:
                return Response(
                    {'error': 'This pupil is already linked to another parent account.'},
                    status=status.HTTP_403_FORBIDDEN
                )
            import hmac
            expected_pin = (student_profile.linking_pin or '').strip().upper()
            if not linking_pin or not expected_pin or not hmac.compare_digest(linking_pin, expected_pin):
                return Response(
                    {'error': 'Valid linking_pin is required to look up this pupil.'},
                    status=status.HTTP_403_FORBIDDEN
                )

        return Response({
            'id': str(student_profile.id),
            'full_name': student_profile.user.full_name,
            'admission_number': student_profile.admission_number,
            'class_name': student_profile.current_class.name if student_profile.current_class else 'Not Assigned',
            'gender': student_profile.gender,
            'status': student_profile.status
        }, status=status.HTTP_200_OK)
    except StudentProfile.DoesNotExist:
        return Response(
            {'error': 'Student not found with this admission number.'},
            status=status.HTTP_404_NOT_FOUND
        )


class NotificationViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]
    tenant_field = 'school'

    def get_queryset(self):
        user = self.request.user
        queryset = self.filter_queryset_by_tenant(
            Notification.objects.select_related('sender', 'recipient')
        )
        if user.role == 'admin':
            scope = self.request.query_params.get('scope')
            if scope == 'sent':
                return queryset.filter(sender=user)
        return queryset.filter(recipient=user)

    def get_serializer_class(self):
        if self.action == 'create':
            return NotificationCreateSerializer
        return NotificationSerializer

    def create(self, request, *args, **kwargs):
        can_send = (
            request.user.has_school_permission('communications.send')
            if hasattr(request.user, 'has_school_permission')
            else (getattr(request.user, 'role', None) == 'admin' or request.user.is_staff)
        )
        if not can_send:
            return Response({'error': 'You do not have permission to send notifications.'}, status=status.HTTP_403_FORBIDDEN)
        serializer = self.get_serializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        notifications = serializer.save()
        return Response({
            'message': f'Sent {len(notifications)} notification(s).',
            'count': len(notifications),
        }, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    def mark_read(self, request, pk=None):
        notification = self.get_object()
        notification.is_read = True
        notification.read_at = timezone.now()
        notification.save(update_fields=['is_read', 'read_at'])
        return Response({'message': 'Notification marked as read.'})

    @action(detail=False, methods=['post'])
    def mark_all_read(self, request):
        updated = self.get_queryset().filter(is_read=False).update(is_read=True, read_at=timezone.now())
        return Response({'message': f'Marked {updated} notification(s) as read.'})

    @action(detail=False, methods=['delete'])
    def clear_all(self, request):
        deleted, _ = self.get_queryset().delete()
        return Response({'message': f'Cleared {deleted} notification(s).'})


# ─── Support Ticket ViewSet ────────────────────────────────────────────────────

class SupportTicketViewSet(TenantScopedViewSetMixin, viewsets.ModelViewSet):
    """
    Parents can create / view / reply to their own tickets.
    Staff with `communications.send` can list all tickets in their school, reply, and change status/priority.
    """
    http_method_names = ['get', 'post', 'patch', 'head', 'options']
    pagination_class = None
    tenant_field = 'school'

    @staticmethod
    def _can_manage_tickets(user):
        if not (user and user.is_authenticated):
            return False
        if getattr(user, 'is_platform_admin', False) or user.is_superuser:
            return True
        if hasattr(user, 'has_school_permission'):
            return user.has_school_permission('communications.send')
        return getattr(user, 'role', None) == 'admin' or user.is_staff

    def get_queryset(self):
        user = self.request.user
        if not user or not user.is_authenticated:
            return SupportTicket.objects.none()

        qs = self.filter_queryset_by_tenant(
            SupportTicket.objects.select_related('parent').prefetch_related('ticket_messages__sender')
        )
        if self._can_manage_tickets(user):
            return qs
        if user.role == 'parent':
            return qs.filter(parent=user)
        # Users without communications.send (other than parent viewing own tickets) have no access
        return SupportTicket.objects.none()

    def get_serializer_class(self):
        if self.action == 'create':
            return CreateSupportTicketSerializer
        if self.action == 'add_message':
            return AddTicketMessageSerializer
        return SupportTicketSerializer

    def get_permissions(self):
        return [IsAuthenticated()]

    def perform_create(self, serializer):
        if self.request.user.role != 'parent':
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Only parents can create support tickets.")
        school = self.get_active_school() or getattr(self.request.user, 'school', None)
        serializer.save(school=school)

    def partial_update(self, request, *args, **kwargs):
        if not self._can_manage_tickets(request.user):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("You do not have permission to update ticket status/priority.")
        return super().partial_update(request, *args, **kwargs)

    @action(detail=True, methods=['post'], url_path='messages')
    def add_message(self, request, pk=None):
        ticket = self.get_object()
        serializer = AddTicketMessageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        can_manage = self._can_manage_tickets(request.user)

        # Parents can only reply to own tickets
        if request.user.role == 'parent' and ticket.parent != request.user:
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("You cannot reply to this ticket.")

        # Only ticket-owning parent or staff with communications.send can reply
        if request.user.role != 'parent' and not can_manage:
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("You do not have permission to reply to support tickets.")

        msg = TicketMessage.objects.create(
            ticket=ticket,
            sender=request.user,
            body=serializer.validated_data['body'],
        )

        # If authorized staff replies, mark all parent messages as read
        if can_manage and request.user.role != 'parent':
            ticket.ticket_messages.filter(sender__role='parent', is_read_by_admin=False).update(is_read_by_admin=True)
            # Auto-move to in_progress if still open
            if ticket.status == 'open':
                ticket.status = 'in_progress'
                ticket.save(update_fields=['status'])

        return Response(TicketMessageSerializer(msg).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['get'], url_path='unread-count')
    def unread_count(self, request):
        """Total unread (parent→admin) messages across tickets in this school – for badge."""
        if not self._can_manage_tickets(request.user):
            return Response({'count': 0})
        school = self.get_active_school()
        qs = TicketMessage.objects.filter(sender__role='parent', is_read_by_admin=False)
        if school:
            qs = qs.filter(ticket__school=school)
        return Response({'count': qs.count()})

