from rest_framework import serializers
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from .models import User, StudentProfile, TeacherProfile, ParentProfile, EnrollmentRequest, Notification, SupportTicket, TicketMessage
from django.db import transaction

class UserSerializer(serializers.ModelSerializer):
    """Serializer for User model - used for responses"""
    full_name = serializers.CharField(read_only=True)
    profile_photo_url = serializers.SerializerMethodField()
    children = serializers.SerializerMethodField()
    is_online = serializers.BooleanField(read_only=True)
    last_seen = serializers.DateTimeField(read_only=True)
    first_login_completed = serializers.BooleanField(read_only=True)
    role = serializers.CharField(read_only=True)
    is_active = serializers.BooleanField(read_only=True)
    school_id = serializers.UUIDField(read_only=True)
    school_slug = serializers.CharField(source='school.slug', read_only=True, default=None)
    school_role_id = serializers.UUIDField(read_only=True)
    school_role_name = serializers.CharField(source='school_role.name', read_only=True, default=None)
    is_platform_admin = serializers.BooleanField(read_only=True)
    permissions = serializers.SerializerMethodField()
    
    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'middle_name', 'last_name',
            'full_name', 'role', 'phone', 'date_of_birth', 'address',
            'profile_photo_url', 'is_active', 'date_joined', 'children',
            'is_online', 'last_seen', 'first_login_completed',
            'school_id', 'school_slug', 'school_role_id', 'school_role_name',
            'is_platform_admin', 'permissions',
        ]
        read_only_fields = [
            'id', 'role', 'is_active', 'date_joined', 'is_online',
            'last_seen', 'first_login_completed', 'school_id', 'school_slug',
            'school_role_id', 'school_role_name', 'is_platform_admin', 'permissions',
        ]
    
    def get_permissions(self, obj):
        if hasattr(obj, 'get_effective_permissions'):
            return obj.get_effective_permissions()
        return []

    def get_profile_photo_url(self, obj):
        if obj.profile_photo:
            return obj.profile_photo.url
        return None

    def get_children(self, obj):
        if obj.role == 'parent' and hasattr(obj, 'children'):
            children = obj.children.all()
            request = self.context.get('request')
            req_user = getattr(request, 'user', None) if request else None
            is_authenticated = bool(req_user and getattr(req_user, 'is_authenticated', False))
            is_admin = is_authenticated and (getattr(req_user, 'role', None) == 'admin' or getattr(req_user, 'is_staff', False) or getattr(req_user, 'is_superuser', False))
            is_parent_self = is_authenticated and req_user.id == obj.id

            result = []
            for child in children:
                is_class_teacher = (
                    is_authenticated and getattr(req_user, 'role', None) == 'teacher' and
                    child.current_class_id and
                    getattr(child.current_class, 'teacher_id', None) == req_user.id
                )
                can_see_sensitive = is_admin or is_parent_self or is_class_teacher

                child_user_data = {
                    'id': child.user.id,
                    'full_name': child.user.full_name,
                    'email': child.user.email,
                    'phone': child.user.phone if can_see_sensitive else None,
                    'date_of_birth': child.user.date_of_birth if can_see_sensitive else None,
                    'address': child.user.address if can_see_sensitive else None,
                    'profile_photo_url': self.get_profile_photo_url(child.user)
                }

                child_profile_data = {
                    'admission_number': child.admission_number,
                    'current_class': {'name': child.current_class.name} if child.current_class else None,
                    'gender': child.gender,
                    'blood_group': child.blood_group if can_see_sensitive else None,
                    'state_of_origin': child.state_of_origin if can_see_sensitive else None,
                    'place_of_birth': child.place_of_birth if can_see_sensitive else None,
                    'emergency_contact_name': child.emergency_contact_name if can_see_sensitive else None,
                    'emergency_contact_phone': child.emergency_contact_phone if can_see_sensitive else None,
                    'emergency_contact_relationship': child.emergency_contact_relationship if can_see_sensitive else None,
                    'medical_conditions': child.medical_conditions if can_see_sensitive else None,
                    'status': child.status,
                    'birth_certificate_url': (
                        child.parent.parent_profile.id_document.url
                        if can_see_sensitive and child.parent and hasattr(child.parent, 'parent_profile')
                        and child.parent.parent_profile.id_document
                        else None
                    )
                }
                result.append({'user': child_user_data, 'profile': child_profile_data})
            return result
        return None


class RegisterSerializer(serializers.ModelSerializer):
    """Serializer for user registration"""
    password = serializers.CharField(
        write_only=True,
        required=True,
        validators=[validate_password],
        style={'input_type': 'password'}
    )
    password_confirm = serializers.CharField(
        write_only=True,
        required=False,
        style={'input_type': 'password'}
    )
    
    class Meta:
        model = User
        fields = [
            'email', 'username', 'first_name', 'last_name',
            'password', 'password_confirm', 'phone', 'date_of_birth'
        ]
    
    def validate(self, attrs):
        if 'password_confirm' in attrs and attrs['password'] != attrs['password_confirm']:
            raise serializers.ValidationError(
                {"password_confirm": "Password fields didn't match."}
            )
        return attrs
    
    def validate_email(self, value):
        if User.objects.filter(email=value.lower()).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return value.lower()
    
    def validate_username(self, value):
        if User.objects.filter(username=value.lower()).exists():
            raise serializers.ValidationError("A user with this username already exists.")
        return value.lower()
    
    def create(self, validated_data):
        validated_data.pop('password_confirm', None)
        validated_data['role'] = 'parent'  # Default role for self-registration
        
        user = User.objects.create_user(
            email=validated_data['email'],
            username=validated_data['username'],
            first_name=validated_data['first_name'],
            last_name=validated_data['last_name'],
            password=validated_data['password'],
            phone=validated_data.get('phone', ''),
            date_of_birth=validated_data.get('date_of_birth'),
            role=validated_data['role']
        )
        
        # Auto-create parent profile
        ParentProfile.objects.create(user=user)
        
        return user


class StudentProfileSerializer(serializers.ModelSerializer):
    parent_name = serializers.CharField(source='parent.full_name', read_only=True, allow_null=True, default=None)
    birth_certificate_url = serializers.SerializerMethodField()
    
    class Meta:
        model = StudentProfile
        fields = '__all__'

    def get_birth_certificate_url(self, obj):
        try:
            if obj.parent and obj.parent.parent_profile and obj.parent.parent_profile.id_document:
                return obj.parent.parent_profile.id_document.url
        except Exception:
            pass
        return None

    def to_representation(self, instance):
        representation = super().to_representation(instance)
        if instance.current_class:
            representation['current_class'] = instance.current_class.name
        else:
            representation['current_class'] = None

        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if user and user.is_authenticated:
            is_admin = user.role == 'admin' or user.is_staff or user.is_superuser
            is_parent = instance.parent_id == user.id
            is_student_self = instance.user_id == user.id
            is_class_teacher = (
                instance.current_class_id and 
                getattr(instance.current_class, 'teacher_id', None) == user.id
            )
            if not is_admin:
                representation.pop('linking_pin', None)
            if not (is_admin or is_parent or is_student_self or is_class_teacher):
                representation.pop('medical_conditions', None)
                representation.pop('emergency_contact_phone', None)
                representation.pop('emergency_contact_name', None)
                representation.pop('emergency_contact_relationship', None)
                representation.pop('birth_certificate_url', None)
        elif not user or not user.is_authenticated:
            representation.pop('linking_pin', None)
            representation.pop('medical_conditions', None)
            representation.pop('emergency_contact_phone', None)
            representation.pop('emergency_contact_name', None)
            representation.pop('emergency_contact_relationship', None)
            representation.pop('birth_certificate_url', None)
        return representation


class TeacherProfileSerializer(serializers.ModelSerializer):
    assigned_class = serializers.SerializerMethodField()
    
    class Meta:
        model = TeacherProfile
        fields = '__all__'

    def get_assigned_class(self, obj):
        assigned_class = obj.user.assigned_classes.first()
        return assigned_class.name if assigned_class else None

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        is_authenticated = bool(user and getattr(user, 'is_authenticated', False))
        is_admin = is_authenticated and (getattr(user, 'role', None) == 'admin' or getattr(user, 'is_staff', False) or getattr(user, 'is_superuser', False))
        is_self = is_authenticated and user.id == instance.user_id
        if not (is_admin or is_self):
            data.pop('monthly_salary', None)
            data.pop('emergency_contact_name', None)
            data.pop('emergency_contact_phone', None)
            data.pop('emergency_contact_relationship', None)
        return data


class ParentProfileSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)
    children = StudentProfileSerializer(source='user.children', many=True, read_only=True)
    passport_photo_url = serializers.SerializerMethodField()
    id_document_url = serializers.SerializerMethodField()
    
    class Meta:
        model = ParentProfile
        fields = '__all__'

    def get_passport_photo_url(self, obj):
        if obj.passport_photo:
            return obj.passport_photo.url
        return None

    def get_id_document_url(self, obj):
        if obj.id_document:
            return obj.id_document.url
        return None


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(required=True, write_only=True)
    new_password = serializers.CharField(required=True, write_only=True, validators=[validate_password])
    
    def validate_old_password(self, value):
        user = self.context['request'].user
        if not user.check_password(value):
            raise serializers.ValidationError("Old password is incorrect.")
        return value
    
# STUDENT PROFILE SERILAIZERS 

class StudentDetailSerializer(serializers.ModelSerializer):
    user = serializers.SerializerMethodField()
    student_profile = StudentProfileSerializer(read_only=True)
    
    class Meta:
        model = User
        fields = ['user', 'student_profile']
        
    def get_user(self, obj):
        return UserSerializer(obj, context=self.context).data


class StudentListSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)
    profile_photo_url = serializers.SerializerMethodField()
    student_profile = StudentProfileSerializer(read_only=True)
    
    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name',
            'full_name', 'role', 'phone', 'date_of_birth', 'address',
            'profile_photo_url', 'is_active', 'date_joined', 'student_profile'
        ]
        
    def get_profile_photo_url(self, obj):
        if obj.profile_photo:
            return obj.profile_photo.url
        return None

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if user and user.is_authenticated:
            is_admin = user.role == 'admin' or user.is_staff or user.is_superuser
            is_self = user.id == instance.id
            is_parent = hasattr(instance, 'student_profile') and instance.student_profile.parent_id == user.id
            if not (is_admin or is_self or is_parent):
                data.pop('phone', None)
                data.pop('address', None)
                data.pop('date_of_birth', None)
        return data
        

class CreateStudentSerializer(serializers.Serializer):
    """Serializer for creating a new student (User + Profile)"""
    email = serializers.EmailField()
    username = serializers.CharField(max_length=150)
    first_name = serializers.CharField(max_length=150)
    middle_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=17, required=False, allow_blank=True)
    date_of_birth = serializers.DateField(required=False, allow_null=True)
    address = serializers.CharField(required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, required=False)
    
    admission_number = serializers.CharField(max_length=50, required=False, allow_blank=True)
    state_of_origin = serializers.CharField(max_length=100, required=False, allow_blank=True)
    place_of_birth = serializers.CharField(max_length=100, required=False, allow_blank=True)
    current_class = serializers.CharField(max_length=50, required=False, allow_blank=True)
    gender = serializers.ChoiceField(choices=['M', 'F'])
    blood_group = serializers.CharField(max_length=5, required=False, allow_blank=True)
    admission_date = serializers.DateField(required=False, allow_null=True)
    parent_id = serializers.UUIDField(required=False, allow_null=True)
    emergency_contact_name = serializers.CharField(max_length=50, required=False, allow_blank=True)
    emergency_contact_phone = serializers.CharField(max_length=17, required=False, allow_blank=True)
    emergency_contact_relationship = serializers.CharField(max_length=50, required=False, allow_blank=True)
    medical_conditions = serializers.CharField(required=False, allow_blank=True)
    status = serializers.ChoiceField(choices=['active', 'graduated', 'transferred', 'suspended'], default='active', required=False)
    profile_photo = serializers.ImageField(required=False, allow_null=True)

    def validate_profile_photo(self, value):
        if not value:
            return value
        from portal.media import validate_image_upload
        request = self.context.get('request')
        school = getattr(getattr(request, 'user', None), 'school', None) or getattr(request, 'tenant', None) if request else None
        return validate_image_upload(value, field_name='profile_photo', school_slug=getattr(school, 'slug', None))
    
    def validate_email(self, value):
        if User.objects.filter(email=value.lower()).exists():
            raise serializers.ValidationError("This email already exists.")
        return value.lower()
    
    def validate_admission_number(self, value):
        if StudentProfile.objects.filter(admission_number=value).exists():
            raise serializers.ValidationError("This admission number already exists")
        return value
    
    def _get_school(self):
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if user and user.is_authenticated and getattr(user, 'school_id', None) and not (getattr(user, 'is_platform_admin', False) or user.is_superuser):
            return user.school
        return getattr(request, 'tenant', None) if request else None

    def validate_parent_id(self, value):
        if value:
            school = self._get_school()
            qs = User.objects.filter(id=value, role='parent')
            if school:
                qs = qs.filter(school=school)
            if not qs.exists():
                raise serializers.ValidationError("Parent with this ID does not exist in this school.")
        return value


    @transaction.atomic
    def create(self, validated_data):
        school = self._get_school()
        password = validated_data.pop('password', None)
        self.context['generated_password'] = password

        profile_photo = validated_data.pop('profile_photo', None)
        current_class_name = validated_data.pop('current_class', '')
        school_class = None
        if current_class_name:
            from academics.models import SchoolClass
            cls_qs = SchoolClass.objects.filter(name__iexact=current_class_name)
            if school:
                cls_qs = cls_qs.filter(school=school)
            school_class = cls_qs.first()

        # Auto-generate admission number if not provided
        import uuid as _uuid
        from django.utils import timezone as _tz
        raw_adm = validated_data.pop('admission_number', '') or ''
        adm_num = raw_adm.strip() or f"ADM{_tz.now().year}{_uuid.uuid4().hex[:6].upper()}"

        profile_fields = {
            'admission_number': adm_num,
            'state_of_origin': validated_data.pop('state_of_origin', ''),
            'place_of_birth': validated_data.pop('place_of_birth', ''),
            'current_class': school_class,
            'gender': validated_data.pop('gender'),
            'blood_group': validated_data.pop('blood_group', ''),
            'admission_date': validated_data.pop('admission_date', None),
            'emergency_contact_name': validated_data.pop('emergency_contact_name', ''),
            'emergency_contact_phone': validated_data.pop('emergency_contact_phone', ''),
            'emergency_contact_relationship': validated_data.pop('emergency_contact_relationship', ''),
            'medical_conditions': validated_data.pop('medical_conditions', ''),
            'status': validated_data.pop('status', 'active'),
        }

        parent_id = validated_data.pop('parent_id', None)
        parent = None
        if parent_id:
            p_qs = User.objects.filter(id=parent_id, role='parent')
            if school:
                p_qs = p_qs.filter(school=school)
            parent = p_qs.first()

        user = User.objects.create_user(
            **validated_data,
            password=password,
            role='student',
            school=school,
        )
        if profile_photo:
            user.profile_photo = profile_photo
            user.save(update_fields=['profile_photo'])

        if not password:
            user.set_unusable_password()
            user.save(update_fields=['password'])
        
        StudentProfile.objects.create(
            user=user,
            parent=parent,
            **profile_fields
        )
        if school_class:
            from academics.services import record_student_class_history
            record_student_class_history(user, school_class, status='enrolled')

        return user


class UpdateStudentSerializer(serializers.Serializer):
    """Serializer for updating an existing student"""
    first_name = serializers.CharField(max_length=150, required=False)
    middle_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False)
    phone = serializers.CharField(max_length=17, required=False, allow_blank=True)
    date_of_birth = serializers.DateField(required=False, allow_null=True)
    address = serializers.CharField(required=False, allow_blank=True)
    is_active = serializers.BooleanField(required=False)
    
    current_class = serializers.CharField(max_length=50, required=False, allow_blank=True)
    blood_group = serializers.CharField(max_length=5, required=False, allow_blank=True)
    state_of_origin = serializers.CharField(max_length=100, required=False, allow_blank=True)
    place_of_birth = serializers.CharField(max_length=100, required=False, allow_blank=True)
    parent_id = serializers.UUIDField(required=False, allow_null=True)
    emergency_contact_name = serializers.CharField(max_length=50, required=False, allow_blank=True)
    emergency_contact_phone = serializers.CharField(max_length=17, required=False, allow_blank=True)
    emergency_contact_relationship = serializers.CharField(max_length=50, required=False, allow_blank=True)
    medical_conditions = serializers.CharField(required=False, allow_blank=True)
    status = serializers.ChoiceField(choices=['active', 'graduated', 'transferred', 'suspended'], required=False)

    @transaction.atomic
    def update(self, instance, validated_data):
        user_fields = ['first_name', 'middle_name', 'last_name', 'phone', 'date_of_birth', 'address', 'is_active']
        for field in user_fields:
            if field in validated_data:
                setattr(instance, field, validated_data[field])
        instance.save()
        
        profile = instance.student_profile
        profile_fields = [
            'blood_group', 'state_of_origin', 'place_of_birth',
            'emergency_contact_name', 'emergency_contact_phone',
            'emergency_contact_relationship', 'medical_conditions', 'status'
        ]
        
        for field in profile_fields:
            if field in validated_data:
                setattr(profile, field, validated_data[field])
        
        if 'current_class' in validated_data:
            current_class_name = validated_data['current_class']
            if current_class_name:
                from academics.models import SchoolClass
                cls_qs = SchoolClass.objects.filter(name__iexact=current_class_name)
                if instance.school_id:
                    cls_qs = cls_qs.filter(school_id=instance.school_id)
                profile.current_class = cls_qs.first()
            else:
                profile.current_class = None

        if 'parent_id' in validated_data:
            parent_id = validated_data['parent_id']
            if parent_id:
                p_qs = User.objects.filter(id=parent_id, role='parent')
                if instance.school_id:
                    p_qs = p_qs.filter(school_id=instance.school_id)
                parent_obj = p_qs.first()
                if not parent_obj:
                    raise serializers.ValidationError({'parent_id': 'Parent not found in this school.'})
                profile.parent = parent_obj
            else:
                profile.parent = None
                
        profile.save()
        if profile.current_class:
            from academics.services import record_student_class_history
            record_student_class_history(instance, profile.current_class, status='enrolled')
        return instance



# TEACHER MANAGEMENT SERIALIZERS

class TeacherDetailSerializer(serializers.ModelSerializer):
    """Complete teacher data including user info - model IS User"""
    user = serializers.SerializerMethodField()
    teacher_profile = TeacherProfileSerializer(read_only=True)
    
    class Meta:
        model = User
        fields = ['user', 'teacher_profile']
        
    def get_user(self, obj):
        return UserSerializer(obj, context=self.context).data


class TeacherListSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)
    profile_photo_url = serializers.SerializerMethodField()
    teacher_profile = TeacherProfileSerializer(read_only=True)
    is_online = serializers.BooleanField(read_only=True)
    last_seen = serializers.DateTimeField(read_only=True)
    first_login_completed = serializers.BooleanField(read_only=True)
    
    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name',
            'full_name', 'role', 'phone', 'date_of_birth', 'address',
            'profile_photo_url', 'is_active', 'date_joined', 'last_login',
            'teacher_profile', 'is_online', 'last_seen', 'first_login_completed'
        ]
        
    def get_profile_photo_url(self, obj):
        if obj.profile_photo:
            return obj.profile_photo.url
        return None

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        is_authenticated = bool(user and getattr(user, 'is_authenticated', False))
        is_admin = is_authenticated and (getattr(user, 'role', None) == 'admin' or getattr(user, 'is_staff', False) or getattr(user, 'is_superuser', False))
        is_self = is_authenticated and user.id == instance.id
        if not (is_admin or is_self):
            data.pop('address', None)
            data.pop('date_of_birth', None)
            if is_authenticated and getattr(user, 'role', None) in ('student', 'parent'):
                data.pop('phone', None)
        return data
        
class CreateTeacherSerializer(serializers.Serializer):
    """Serializer for creating a new teacher"""
    email = serializers.EmailField()
    username = serializers.CharField(max_length=150)
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=17, required=False, allow_blank=True)
    date_of_birth = serializers.DateField(required=False, allow_null=True)
    address = serializers.CharField(required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, required=False)
    profile_photo = serializers.ImageField(required=False, allow_null=True)
    
    staff_id = serializers.CharField(max_length=20)

    def validate_profile_photo(self, value):
        if not value:
            return value
        from portal.media import validate_image_upload
        request = self.context.get('request')
        school = getattr(getattr(request, 'user', None), 'school', None) or getattr(request, 'tenant', None) if request else None
        return validate_image_upload(value, field_name='profile_photo', school_slug=getattr(school, 'slug', None))
    employment_status = serializers.ChoiceField(
        choices=['full_time', 'part_time', 'contract'],
        default='full_time'
    )
    
    date_of_joining = serializers.DateField(required=False, allow_null=False)
    highest_qualification = serializers.CharField(max_length=100, required=False, allow_blank=True)
    specialization = serializers.CharField(max_length=100, required=False, allow_blank=True)
    years_of_experience = serializers.IntegerField(default=0)
    subjects_taught = serializers.CharField(required=False, allow_blank=True)
    monthly_salary = serializers.DecimalField(max_digits=10, decimal_places=2, required=False)
    is_class_teacher = serializers.BooleanField(default=False)
    assigned_class = serializers.CharField(max_length=50, required=False, allow_blank=True)
    emergency_contact_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    emergency_contact_phone = serializers.CharField(max_length=17, required=False, allow_blank=True)
    
    def validate_email(self, value):
        if User.objects.filter(email=value.lower()).exists():
            raise serializers.ValidationError("This email already exists.")
        return value.lower()
    
    def validate_username(self, value):
        if User.objects.filter(username=value.lower()).exists():
            raise serializers.ValidationError("This username already exists.")
        return value.lower()
    
    
    def validate_staff_id(self, value):
        if TeacherProfile.objects.filter(staff_id=value).exists():
            raise serializers.ValidationError("This staff id already exists.")
        return value.lower()
    
    
    @transaction.atomic
    def create(self, validated_data):
        import secrets
        import string
        request = self.context.get('request')
        req_user = getattr(request, 'user', None) if request else None
        school = (
            req_user.school
            if (req_user and req_user.is_authenticated and getattr(req_user, 'school_id', None) and not (getattr(req_user, 'is_platform_admin', False) or req_user.is_superuser))
            else (getattr(request, 'tenant', None) if request else None)
        )

        password = validated_data.pop('password', None)
        if not password:
            alphabet = string.ascii_letters + string.digits
            password = ''.join(secrets.choice(alphabet) for _ in range(16))
        profile_photo = validated_data.pop('profile_photo', None)

        profile_fields = {
            'staff_id': validated_data.pop('staff_id'),
            'employment_status': validated_data.pop('employment_status', 'full_time'),
            'date_of_joining': validated_data.pop('date_of_joining', None),
            'highest_qualification': validated_data.pop('highest_qualification', ''),
            'specialization': validated_data.pop('specialization', ''),
            'years_of_experience': validated_data.pop('years_of_experience', 0),
            'subjects_taught': validated_data.pop('subjects_taught', ''),
            'monthly_salary': validated_data.pop('monthly_salary', None),
            'is_class_teacher': validated_data.pop('is_class_teacher', False),
            'emergency_contact_name': validated_data.pop('emergency_contact_name', ''),
            'emergency_contact_phone': validated_data.pop('emergency_contact_phone', ''),
        }

        assigned_class_name = validated_data.pop('assigned_class', '')

        user = User.objects.create_user(
            **validated_data,
            password=password,
            role='teacher',
            school=school,
        )
        if profile_photo:
            user.profile_photo = profile_photo
            user.save(update_fields=['profile_photo'])

        TeacherProfile.objects.create(
            user=user,
            **profile_fields
        )

        if assigned_class_name:
            from academics.models import SchoolClass
            cls_qs = SchoolClass.objects.filter(name=assigned_class_name)
            if school:
                cls_qs = cls_qs.filter(school=school)
            school_class = cls_qs.first()
            if school_class:
                school_class.teacher = user
                school_class.save()

        return user


class UpdateTeacherSerializer(serializers.Serializer):
    """Serializer for updating an existing teacher"""
    first_name = serializers.CharField(max_length=150, required=False)
    last_name = serializers.CharField(max_length=150, required=False)
    phone = serializers.CharField(max_length=17, required=False, allow_blank=True)
    date_of_birth = serializers.DateField(required=False, allow_null=True)
    address = serializers.CharField(required=False, allow_blank=True)
    is_active = serializers.BooleanField(required=False)
    profile_photo = serializers.ImageField(required=False, allow_null=True)
    
    employment_status = serializers.ChoiceField(
        choices=['full_time', 'part_time', 'contract'],
        required=False
    )
    highest_qualification = serializers.CharField(max_length=100, required=False, allow_blank=True)
    specialization = serializers.CharField(max_length=100, required=False, allow_blank=True)
    years_of_experience = serializers.IntegerField(required=False)
    subjects_taught = serializers.CharField(required=False, allow_blank=True)
    monthly_salary = serializers.DecimalField(max_digits=10, decimal_places=2, required=False, allow_null=True)
    is_class_teacher = serializers.BooleanField(required=False)
    assigned_class = serializers.CharField(max_length=50, required=False, allow_blank=True)
    emergency_contact_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    emergency_contact_phone = serializers.CharField(max_length=17, required=False, allow_blank=True)

    @transaction.atomic
    def update(self, instance, validated_data):
        profile_photo = validated_data.pop('profile_photo', None)
        user_fields = ['first_name', 'last_name', 'phone', 'date_of_birth', 'address', 'is_active']
        for field in user_fields:
            if field in validated_data:
                setattr(instance, field, validated_data[field])
        if profile_photo:
            instance.profile_photo = profile_photo
        instance.save()
        
        profile = instance.teacher_profile
        profile_fields = [
            'employment_status', 'highest_qualification', 'specialization',
            'years_of_experience', 'subjects_taught', 'monthly_salary',
            'is_class_teacher', 'emergency_contact_name', 'emergency_contact_phone'
        ]
        for field in profile_fields:
            if field in validated_data:
                setattr(profile, field, validated_data[field])
        profile.save()
        
        if 'assigned_class' in validated_data:
            assigned_class_name = validated_data['assigned_class']
            from academics.models import SchoolClass
            
            # Remove this teacher from any classes they were previously assigned to
            SchoolClass.objects.filter(teacher=instance).update(teacher=None)
            
            if assigned_class_name:
                cls_qs = SchoolClass.objects.filter(name__iexact=assigned_class_name)
                if instance.school_id:
                    cls_qs = cls_qs.filter(school_id=instance.school_id)
                school_class = cls_qs.first()
                if school_class:
                    school_class.teacher = instance
                    school_class.save()
                    
        return instance


class CreateParentSerializer(serializers.Serializer):
    """Serializer for creating a new parent by admin"""
    email = serializers.EmailField()
    username = serializers.CharField(max_length=150)
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=17, required=False, allow_blank=True)
    date_of_birth = serializers.DateField(required=False, allow_null=True)
    address = serializers.CharField(required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, required=False)
    profile_photo = serializers.ImageField(required=False, allow_null=True)
    
    relationship_to_student = serializers.ChoiceField(
        choices=['father', 'mother', 'guardian', 'other'],
        default='guardian'
    )
    occupation = serializers.CharField(max_length=100, required=False, allow_blank=True)
    employer = serializers.CharField(max_length=150, required=False, allow_blank=True)
    office_address = serializers.CharField(required=False, allow_blank=True)
    office_phone = serializers.CharField(max_length=17, required=False, allow_blank=True)
    alternate_phone = serializers.CharField(max_length=17, required=False, allow_blank=True)
    
    student_ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False
    )

    def validate_email(self, value):
        if User.objects.filter(email=value.lower()).exists():
            raise serializers.ValidationError("This email already exists.")
        return value.lower()
    
    def validate_username(self, value):
        if User.objects.filter(username=value.lower()).exists():
            raise serializers.ValidationError("This username already exists.")
        return value.lower()

    @transaction.atomic
    def create(self, validated_data):
        import secrets
        import string
        
        password = validated_data.pop('password', None)
        if not password:
            alphabet = string.ascii_letters + string.digits
            password = ''.join(secrets.choice(alphabet) for i in range(8))
            
        student_ids = validated_data.pop('student_ids', [])
        profile_photo = validated_data.pop('profile_photo', None)
        
        profile_fields = {
            'relationship_to_student': validated_data.pop('relationship_to_student', 'guardian'),
            'occupation': validated_data.pop('occupation', ''),
            'employer': validated_data.pop('employer', ''),
            'office_address': validated_data.pop('office_address', ''),
            'office_phone': validated_data.pop('office_phone', ''),
            'alternate_phone': validated_data.pop('alternate_phone', ''),
        }
        
        request = self.context.get('request')
        req_user = getattr(request, 'user', None) if request else None
        school = (
            req_user.school
            if (req_user and req_user.is_authenticated and getattr(req_user, 'school_id', None) and not (getattr(req_user, 'is_platform_admin', False) or req_user.is_superuser))
            else (getattr(request, 'tenant', None) if request else None)
        )

        user_fields = {
            'email': validated_data['email'],
            'username': validated_data['username'],
            'first_name': validated_data['first_name'],
            'last_name': validated_data['last_name'],
            'phone': validated_data.get('phone', ''),
            'date_of_birth': validated_data.get('date_of_birth'),
            'address': validated_data.get('address', ''),
            'role': 'parent',
            'school': school,
        }

        user = User.objects.create_user(**user_fields, password=password)
        if profile_photo:
            user.profile_photo = profile_photo
            user.save(update_fields=['profile_photo'])

        ParentProfile.objects.create(
            user=user,
            **profile_fields
        )

        if student_ids:
            sp_qs = StudentProfile.objects.filter(user_id__in=student_ids)
            if school:
                sp_qs = sp_qs.filter(user__school=school)
            sp_qs.update(parent=user)
            
        return user


class UpdateParentSerializer(serializers.Serializer):
    """Serializer for updating an existing parent by admin"""
    first_name = serializers.CharField(max_length=150, required=False)
    last_name = serializers.CharField(max_length=150, required=False)
    phone = serializers.CharField(max_length=17, required=False, allow_blank=True)
    date_of_birth = serializers.DateField(required=False, allow_null=True)
    address = serializers.CharField(required=False, allow_blank=True)
    is_active = serializers.BooleanField(required=False)
    profile_photo = serializers.ImageField(required=False, allow_null=True)
    
    relationship_to_student = serializers.ChoiceField(
        choices=['father', 'mother', 'guardian', 'other'],
        required=False
    )
    occupation = serializers.CharField(max_length=100, required=False, allow_blank=True)
    employer = serializers.CharField(max_length=150, required=False, allow_blank=True)
    office_address = serializers.CharField(required=False, allow_blank=True)
    office_phone = serializers.CharField(max_length=17, required=False, allow_blank=True)
    alternate_phone = serializers.CharField(max_length=17, required=False, allow_blank=True)
    
    student_ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False
    )

    @transaction.atomic
    def update(self, instance, validated_data):
        profile_photo = validated_data.pop('profile_photo', None)
        user_fields = ['first_name', 'last_name', 'phone', 'date_of_birth', 'address', 'is_active']
        for field in user_fields:
            if field in validated_data:
                setattr(instance, field, validated_data[field])
        if profile_photo:
            instance.profile_photo = profile_photo
        instance.save()
        
        profile, created = ParentProfile.objects.get_or_create(user=instance)
        profile_fields = [
            'relationship_to_student', 'occupation', 'employer',
            'office_address', 'office_phone', 'alternate_phone'
        ]
        for field in profile_fields:
            if field in validated_data:
                setattr(profile, field, validated_data[field])
        profile.save()
        
        if 'student_ids' in validated_data:
            student_ids = validated_data['student_ids']
            # Unlink previous students within the same school
            prev_qs = StudentProfile.objects.filter(parent=instance)
            if instance.school_id:
                prev_qs = prev_qs.filter(user__school_id=instance.school_id)
            prev_qs.update(parent=None)
            if student_ids:
                next_qs = StudentProfile.objects.filter(user_id__in=student_ids)
                if instance.school_id:
                    next_qs = next_qs.filter(user__school_id=instance.school_id)
                next_qs.update(parent=instance)
                
        return instance


    # Parent Details Serializers
    
class ParentDetailSerializer(serializers.ModelSerializer):
    """Complete parent data with children"""
    full_name = serializers.CharField(read_only=True)
    parent_profile = ParentProfileSerializer(read_only=True)
    children = serializers.SerializerMethodField()
    profile_photo_url = serializers.SerializerMethodField()
    
    class Meta:
        model = User
        fields = ['id', 'username', 'email', 'first_name', 'last_name', 'full_name',
                  'role', 'phone', 'date_of_birth', 'address', 'is_active',
                  'date_joined', 'profile_photo_url', 'parent_profile', 'children']

    def get_profile_photo_url(self, obj):
        return UserSerializer(obj, context=self.context).data.get('profile_photo_url')
        
    def get_children(self, obj):
        children_profiles = obj.children.all()
        children_data = []
        for profile in children_profiles:
            children_data.append({
                'user': UserSerializer(profile.user, context=self.context).data,
                'profile': StudentProfileSerializer(profile, context=self.context).data
            })
        return children_data  

class EnrollmentRequestSerializer(serializers.ModelSerializer):
    class Meta:
        model = EnrollmentRequest
        fields = '__all__'
        read_only_fields = ['id', 'status', 'parent_user', 'approval_date', 'exam_date', 'exam_time', 'exam_hall', 'created_at', 'updated_at']
        extra_kwargs = {
            'password': {'write_only': True, 'required': False, 'allow_blank': True}
        }


class NotificationSerializer(serializers.ModelSerializer):
    sender_name = serializers.CharField(source='sender.full_name', read_only=True)
    recipient_name = serializers.CharField(source='recipient.full_name', read_only=True)

    class Meta:
        model = Notification
        fields = [
            'id', 'sender', 'sender_name', 'recipient', 'recipient_name',
            'title', 'message', 'category', 'audience', 'is_read',
            'created_at', 'read_at'
        ]
        read_only_fields = ['id', 'sender', 'recipient', 'created_at', 'read_at']


class NotificationCreateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=180)
    message = serializers.CharField()
    category = serializers.ChoiceField(
        choices=['general', 'attendance', 'finance', 'academics', 'enrollment'],
        default='general',
        required=False
    )
    audience = serializers.ChoiceField(
        choices=['selected', 'all_teachers', 'all_parents', 'all_students', 'all_staff'],
        default='selected'
    )
    recipient_ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False,
        allow_empty=True
    )

    def validate(self, attrs):
        audience = attrs.get('audience', 'selected')
        recipient_ids = attrs.get('recipient_ids', [])
        if audience == 'selected' and not recipient_ids:
            raise serializers.ValidationError({'recipient_ids': 'Select at least one recipient.'})
        return attrs

    def create(self, validated_data):
        request = self.context['request']
        sender = request.user
        audience = validated_data.get('audience', 'selected')
        recipient_ids = validated_data.get('recipient_ids', [])
        school = (
            sender.school
            if (getattr(sender, 'school_id', None) and not (getattr(sender, 'is_platform_admin', False) or sender.is_superuser))
            else getattr(request, 'tenant', None)
        )

        if audience == 'all_teachers':
            recipients = User.objects.filter(role='teacher', is_active=True)
        elif audience == 'all_parents':
            recipients = User.objects.filter(role='parent', is_active=True)
        elif audience == 'all_students':
            recipients = User.objects.filter(role='student', is_active=True)
        elif audience == 'all_staff':
            recipients = User.objects.filter(role__in=['admin', 'teacher'], is_active=True)
        else:
            recipients = User.objects.filter(id__in=recipient_ids, is_active=True)

        if school is not None:
            recipients = recipients.filter(school=school)
        else:
            recipients = recipients.filter(school__isnull=True)

        notifications = [
            Notification(
                school=school,
                sender=sender,
                recipient=recipient,
                title=validated_data['title'],
                message=validated_data['message'],
                category=validated_data.get('category', 'general'),
                audience=audience
            )
            for recipient in recipients.exclude(id=sender.id)
        ]
        return Notification.objects.bulk_create(notifications)


# ─── Support Ticket Serializers ──────────────────────────────────────────────

class TicketMessageSerializer(serializers.ModelSerializer):
    sender_name = serializers.SerializerMethodField()
    sender_role = serializers.SerializerMethodField()

    class Meta:
        model = TicketMessage
        fields = ['id', 'sender_name', 'sender_role', 'body', 'created_at']
        read_only_fields = ['id', 'sender_name', 'sender_role', 'created_at']

    def get_sender_name(self, obj):
        return obj.sender.full_name

    def get_sender_role(self, obj):
        return obj.sender.role


class SupportTicketSerializer(serializers.ModelSerializer):
    messages = TicketMessageSerializer(source='ticket_messages', many=True, read_only=True)
    parent_name = serializers.SerializerMethodField()
    unread_count = serializers.SerializerMethodField()

    class Meta:
        model = SupportTicket
        fields = [
            'id', 'parent_name', 'subject', 'category', 'status', 'priority',
            'created_at', 'updated_at', 'messages', 'unread_count',
        ]
        read_only_fields = ['id', 'parent_name', 'created_at', 'updated_at', 'messages', 'unread_count']

    def get_parent_name(self, obj):
        return obj.parent.full_name

    def get_unread_count(self, obj):
        return obj.unread_admin_count


class CreateSupportTicketSerializer(serializers.ModelSerializer):
    body = serializers.CharField(write_only=True)

    class Meta:
        model = SupportTicket
        fields = ['subject', 'category', 'priority', 'body']

    def create(self, validated_data):
        body = validated_data.pop('body')
        request = self.context['request']
        ticket = SupportTicket.objects.create(parent=request.user, **validated_data)
        TicketMessage.objects.create(ticket=ticket, sender=request.user, body=body)
        return ticket


class AddTicketMessageSerializer(serializers.ModelSerializer):
    class Meta:
        model = TicketMessage
        fields = ['body']

