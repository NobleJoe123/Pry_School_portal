from rest_framework import serializers
from .models import FeeType, StudentFee, PaymentRecord, Payroll, PayrollAuditLog
from accounts.serializers import UserSerializer

class FeeTypeSerializer(serializers.ModelSerializer):
    level_name = serializers.CharField(source='level.name', read_only=True)

    class Meta:
        model = FeeType
        fields = '__all__'

class StudentFeeSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source='student.full_name', read_only=True)
    admission_number = serializers.CharField(source='student.student_profile.admission_number', read_only=True, allow_null=True, default=None)
    class_name = serializers.CharField(source='student.student_profile.current_class.name', read_only=True, allow_null=True, default=None)
    fee_type_name = serializers.CharField(source='fee_type.name', read_only=True)
    fee_type_amount = serializers.DecimalField(source='fee_type.amount', max_digits=12, decimal_places=2, read_only=True)
    term_name = serializers.CharField(source='term.name', read_only=True)
    academic_year_name = serializers.CharField(source='term.academic_year.name', read_only=True, allow_null=True, default=None)
    balance = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = StudentFee
        fields = '__all__'
        read_only_fields = ('id', 'school', 'amount_paid', 'status')

    def validate(self, attrs):
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        student = attrs.get('student', getattr(self.instance, 'student', None))
        fee_type = attrs.get('fee_type', getattr(self.instance, 'fee_type', None))
        term = attrs.get('term', getattr(self.instance, 'term', None))
        if user and user.is_authenticated and getattr(user, 'school_id', None) and not (getattr(user, 'is_platform_admin', False) or user.is_superuser):
            school_id = user.school_id
            if student and getattr(student, 'school_id', None) != school_id:
                raise serializers.ValidationError({'student': 'Student does not belong to your school.'})
            if fee_type and getattr(fee_type, 'school_id', None) != school_id:
                raise serializers.ValidationError({'fee_type': 'Fee type does not belong to your school.'})
            if term and term.academic_year and term.academic_year.school_id != school_id:
                raise serializers.ValidationError({'term': 'Term does not belong to your school.'})
        return attrs

class PaymentRecordSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source='student_fee.student.full_name', read_only=True)
    student_id = serializers.CharField(source='student_fee.student.id', read_only=True)
    admission_number = serializers.CharField(source='student_fee.student.student_profile.admission_number', read_only=True, allow_null=True, default=None)
    class_name = serializers.CharField(source='student_fee.student.student_profile.current_class.name', read_only=True, allow_null=True, default=None)
    fee_type_name = serializers.CharField(source='student_fee.fee_type.name', read_only=True)
    fee_type_amount = serializers.DecimalField(source='student_fee.fee_type.amount', max_digits=12, decimal_places=2, read_only=True)
    term_name = serializers.CharField(source='student_fee.term.name', read_only=True)
    academic_year_name = serializers.CharField(source='student_fee.term.academic_year.name', read_only=True, allow_null=True, default=None)
    balance_after = serializers.DecimalField(source='student_fee.balance', max_digits=12, decimal_places=2, read_only=True)
    fee_status = serializers.CharField(source='student_fee.status', read_only=True)
    received_by_name = serializers.CharField(source='received_by.full_name', read_only=True, allow_null=True)
    parent_name = serializers.CharField(source='student_fee.student.student_profile.parent.full_name', read_only=True, allow_null=True, default=None)
    confirmed_by_name = serializers.CharField(source='confirmed_by.full_name', read_only=True, allow_null=True)
    rejected_by_name = serializers.CharField(source='rejected_by.full_name', read_only=True, allow_null=True)
    payment_status = serializers.SerializerMethodField()
    receipt_number = serializers.SerializerMethodField()

    def get_payment_status(self, obj):
        """Convenience field: 'confirmed' | 'rejected' | 'pending'"""
        if obj.is_rejected:
            return 'rejected'
        if obj.is_confirmed:
            return 'confirmed'
        return 'pending'

    def get_receipt_number(self, obj):
        short_id = str(obj.id).replace('-', '')[:8].upper()
        return f"REC-{short_id}"

    class Meta:
        model = PaymentRecord
        fields = '__all__'
        read_only_fields = (
            'id', 'received_by', 'is_confirmed', 'confirmed_by', 'confirmed_at',
            'is_rejected', 'rejected_by', 'rejected_at',
        )

class PayrollSerializer(serializers.ModelSerializer):
    teacher_name = serializers.CharField(source='teacher.full_name', read_only=True)
    staff_name = serializers.CharField(source='teacher.full_name', read_only=True)
    staff_role = serializers.CharField(source='teacher.role', read_only=True)
    staff_id = serializers.SerializerMethodField()
    employment_status = serializers.SerializerMethodField()
    profile_photo_url = serializers.SerializerMethodField()
    gross_salary = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    total_allowances = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    total_bonuses = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    total_deductions = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    net_salary = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    approved_by_name = serializers.CharField(source='approved_by.full_name', read_only=True, allow_null=True)

    def get_staff_id(self, obj):
        profile = getattr(obj.teacher, 'teacher_profile', None)
        return getattr(profile, 'staff_id', None) or obj.teacher.username

    def get_employment_status(self, obj):
        profile = getattr(obj.teacher, 'teacher_profile', None)
        return getattr(profile, 'employment_status', None)

    def get_profile_photo_url(self, obj):
        if obj.teacher and obj.teacher.profile_photo:
            return obj.teacher.profile_photo.url
        return None

    class Meta:
        model = Payroll
        fields = '__all__'
        read_only_fields = (
            'id', 'school', 'status', 'approved_by', 'approved_at',
            'locked_at', 'payment_date', 'payment_reference', 'created_at', 'updated_at',
        )

    def validate_month(self, value):
        if value < 1 or value > 12:
            raise serializers.ValidationError('Month must be between 1 and 12.')
        return value

    def validate_year(self, value):
        if value < 2000 or value > 2100:
            raise serializers.ValidationError('Enter a valid year.')
        return value

    def validate(self, attrs):
        money_fields = (
            'basic_salary', 'housing_allowance', 'transport_allowance',
            'meal_allowance', 'responsibility_allowance', 'overtime', 'bonuses',
            'tax', 'pension', 'loans', 'other_deductions', 'deductions',
            'leave_adjustment', 'attendance_adjustment',
        )
        for field in money_fields:
            if field in attrs and attrs[field] is not None and attrs[field] < 0:
                raise serializers.ValidationError({field: 'Amount cannot be negative.'})
        teacher = attrs.get('teacher', getattr(self.instance, 'teacher', None))
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if teacher and user and user.is_authenticated and getattr(user, 'school_id', None) and not (getattr(user, 'is_platform_admin', False) or user.is_superuser):
            if getattr(teacher, 'school_id', None) != user.school_id:
                raise serializers.ValidationError({'teacher': 'Staff member does not belong to your school.'})
        return attrs


class PayrollAuditLogSerializer(serializers.ModelSerializer):
    user_name = serializers.CharField(source='user.full_name', read_only=True, allow_null=True)

    class Meta:
        model = PayrollAuditLog
        fields = '__all__'


class PayrollDetailSerializer(PayrollSerializer):
    """Extended payroll serializer including nested audit logs — used for payslip detail views."""
    audit_logs = PayrollAuditLogSerializer(many=True, read_only=True)
    school_name = serializers.SerializerMethodField()
    staff_email = serializers.SerializerMethodField()
    staff_phone = serializers.SerializerMethodField()
    staff_department = serializers.SerializerMethodField()
    date_of_joining = serializers.SerializerMethodField()

    def get_school_name(self, obj):
        if obj.school_id and obj.school:
            return obj.school.name
        if obj.teacher_id and getattr(obj.teacher, 'school', None):
            return obj.teacher.school.name
        return "Skulify Academic Portal"

    def get_staff_email(self, obj):
        return obj.teacher.email if obj.teacher else None

    def get_staff_phone(self, obj):
        return obj.teacher.phone if obj.teacher else None

    def get_staff_department(self, obj):
        return obj.department or (
            'Teaching' if obj.teacher and obj.teacher.role == 'teacher' else 'Administration'
        )

    def get_date_of_joining(self, obj):
        profile = getattr(obj.teacher, 'teacher_profile', None)
        doj = getattr(profile, 'date_of_joining', None)
        return str(doj) if doj else None

    class Meta(PayrollSerializer.Meta):
        pass
