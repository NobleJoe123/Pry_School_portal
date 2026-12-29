from django.urls import reverse
from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
from rest_framework import status
from academics.models import AcademicYear, Term, ReportCard

User = get_user_model()

class ReportCardTests(APITestCase):
    def setUp(self):
        from academics.models import ClassLevel, SchoolClass
        from accounts.models import StudentProfile

        # Create academic year and term
        self.year = AcademicYear.objects.create(
            name="2025/2026",
            start_date="2025-09-01",
            end_date="2026-07-20",
            is_current=True
        )
        self.term = Term.objects.create(
            academic_year=self.year,
            name="1st Term",
            start_date="2025-09-01",
            end_date="2025-12-15",
            is_current=True
        )

        # Create users
        self.admin = User.objects.create_user(
            email="admin@test.com",
            username="adminuser",
            first_name="Admin",
            last_name="User",
            role="admin",
            password="securepassword123"
        )
        self.teacher = User.objects.create_user(
            email="teacher@test.com",
            username="teacheruser",
            first_name="Teacher",
            last_name="User",
            role="teacher",
            password="securepassword123"
        )
        self.student = User.objects.create_user(
            email="student@test.com",
            username="studentuser",
            first_name="Student",
            last_name="User",
            role="student",
            password="securepassword123"
        )

        # Create academic structure
        self.level = ClassLevel.objects.create(name="Primary 1", numeric_level=1)
        self.school_class = SchoolClass.objects.create(
            name="Primary 1A",
            level=self.level,
            teacher=self.teacher,
            academic_year=self.year
        )

        # Create StudentProfile linking student to current_class
        self.student_profile = StudentProfile.objects.create(
            user=self.student,
            admission_number="ADM2026001",
            current_class=self.school_class
        )

        # Configure complete 100%-weighted assessments & scores so valid publication tests pass M2-ACD-003
        from academics.models import Subject, AssessmentType, Assessment, StudentScore
        self.base_subject = Subject.objects.create(name="English Language", code="ENG-RC1", level=self.level)
        self.base_at_1 = AssessmentType.objects.create(name="Coursework", max_score=40, weight=40)
        self.base_at_2 = AssessmentType.objects.create(name="Term Exam", max_score=60, weight=60)
        self.base_ass_1 = Assessment.objects.create(
            name="Coursework 1", assessment_type=self.base_at_1,
            school_class=self.school_class, subject=self.base_subject, term=self.term,
        )
        self.base_ass_2 = Assessment.objects.create(
            name="Term Exam 1", assessment_type=self.base_at_2,
            school_class=self.school_class, subject=self.base_subject, term=self.term,
        )
        StudentScore.objects.create(student=self.student, assessment=self.base_ass_1, score_obtained=30)
        StudentScore.objects.create(student=self.student, assessment=self.base_ass_2, score_obtained=48)

        # Create base report card
        self.report_card = ReportCard.objects.create(
            student=self.student,
            term=self.term,
            teacher_remarks="Initial teacher remark",
            admin_remarks="Initial admin remark",
            is_published=False
        )

        self.list_url = reverse('reportcard-list')
        self.detail_url = reverse('reportcard-detail', kwargs={'pk': self.report_card.id})
        self.bulk_url = reverse('reportcard-bulk-comment-and-publish')

    def test_teacher_can_edit_teacher_remarks_only(self):
        self.client.force_authenticate(user=self.teacher)
        
        # Try to modify teacher_remarks (should succeed)
        response = self.client.patch(self.detail_url, {'teacher_remarks': 'Updated teacher remark'})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.report_card.refresh_from_db()
        self.assertEqual(self.report_card.teacher_remarks, 'Updated teacher remark')

        # Try to modify admin_remarks (should fail)
        response = self.client.patch(self.detail_url, {'admin_remarks': 'Malicious admin remark'})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('admin_remarks', response.data)

        # Try to publish (should fail)
        response = self.client.patch(self.detail_url, {'is_published': True})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('is_published', response.data)

    def test_admin_can_edit_all_fields(self):
        self.client.force_authenticate(user=self.admin)
        
        data = {
            'teacher_remarks': 'Admin changing teacher remark',
            'admin_remarks': 'Approved by Admin',
            'is_published': True
        }
        response = self.client.patch(self.detail_url, data)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.report_card.refresh_from_db()
        self.assertEqual(self.report_card.teacher_remarks, 'Admin changing teacher remark')
        self.assertEqual(self.report_card.admin_remarks, 'Approved by Admin')
        self.assertTrue(self.report_card.is_published)

    def test_admin_bulk_comment_and_publish(self):
        self.client.force_authenticate(user=self.admin)
        
        payload = {
            'term': str(self.term.id),
            'records': [
                {
                    'student_id': str(self.student.id),
                    'admin_remarks': 'Excellent student!',
                    'is_published': True
                }
            ]
        }
        
        response = self.client.post(self.bulk_url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.report_card.refresh_from_db()
        self.assertEqual(self.report_card.admin_remarks, 'Excellent student!')
        self.assertTrue(self.report_card.is_published)

    def test_parent_score_visibility_requires_admin_publishing(self):
        from academics.models import Subject, AssessmentType, Assessment, StudentScore
        from accounts.models import ParentProfile

        # Setup Parent and link student
        parent_user = User.objects.create_user(
            email="parent@test.com",
            username="parentuser",
            role="parent",
            password="securepassword123"
        )
        ParentProfile.objects.create(user=parent_user)
        self.student_profile.parent = parent_user
        self.student_profile.save()

        # Create Subject, Assessment, Score
        subj = Subject.objects.create(name="Mathematics", code="MATH1", level=self.level)
        ass_type = AssessmentType.objects.create(name="CA 1", max_score=40, weight=40)
        assessment = Assessment.objects.create(
            name="Math CA",
            assessment_type=ass_type,
            school_class=self.school_class,
            subject=subj,
            term=self.term
        )
        score = StudentScore.objects.create(student=self.student, assessment=assessment, score_obtained=35)

        # Authenticate as Parent
        self.client.force_authenticate(user=parent_user)
        scores_url = reverse('studentscore-list')

        # Before ReportCard publication, score should NOT be returned to parent
        self.report_card.is_published = False
        self.report_card.save()
        res_unpublished = self.client.get(scores_url)
        self.assertEqual(res_unpublished.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_unpublished.data.get('results', res_unpublished.data)), 0)

        # After ReportCard is published by Admin, score SHOULD be visible to parent
        self.report_card.is_published = True
        self.report_card.save()
        res_published = self.client.get(scores_url)
        self.assertEqual(res_published.status_code, status.HTTP_200_OK)
        results = res_published.data.get('results', res_published.data)
        result_ids = [r['id'] for r in results]
        self.assertIn(str(score.id), result_ids)

    def test_transition_vacation_sends_notification_with_next_term_resumption(self):
        from accounts.models import Notification
        
        # Create second term
        term2 = Term.objects.create(
            academic_year=self.year,
            name="2nd Term",
            start_date="2026-01-10",
            end_date="2026-04-10",
            resumption_date="2026-01-10",
            is_current=False
        )

        self.client.force_authenticate(user=self.admin)
        vacation_url = reverse('term-transition-vacation', kwargs={'pk': self.term.id})
        res = self.client.post(vacation_url)
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        # Verify notification was sent containing next term resumption message
        notif = Notification.objects.filter(title__icontains="Vacation Period").first()
        self.assertIsNotNone(notif)
        self.assertIn("next term begins on", notif.message.lower())


class AcademicSessionTests(APITestCase):
    def setUp(self):
        from academics.models import ClassLevel, SchoolClass
        from accounts.models import StudentProfile
        from finance.models import FeeType

        self.admin = User.objects.create_user(
            email="admin_sess@test.com", username="adminsess", first_name="Admin", last_name="Sess", role="admin", password="password"
        )
        self.teacher = User.objects.create_user(
            email="teacher_sess@test.com", username="teachersess", first_name="Teach", last_name="Sess", role="teacher", password="password"
        )
        self.parent = User.objects.create_user(
            email="parent_sess@test.com", username="parentsess", first_name="Par", last_name="Sess", role="parent", password="password"
        )
        self.student = User.objects.create_user(
            email="pupil_sess@test.com", username="pupilsess", first_name="Pupil", last_name="Sess", role="student", password="password"
        )

        self.year1 = AcademicYear.objects.create(name="2025/2026", start_date="2025-09-01", end_date="2026-07-20", is_current=True)
        self.term1 = Term.objects.create(academic_year=self.year1, name="1st Term", start_date="2025-09-01", end_date="2025-12-15", is_current=True)

        self.year2 = AcademicYear.objects.create(name="2026/2027", start_date="2026-09-01", end_date="2027-07-20", is_current=False)
        self.term2_1 = Term.objects.create(academic_year=self.year2, name="1st Term", start_date="2026-09-01", end_date="2026-12-15", is_current=False)

        self.level = ClassLevel.objects.create(name="Basic 1", numeric_level=1)
        self.school_class = SchoolClass.objects.create(name="Basic 1A", level=self.level, academic_year=self.year1)
        self.student_profile = StudentProfile.objects.create(user=self.student, admission_number="ADM-SESS-1", current_class=self.school_class, parent=self.parent)

        self.fee_type = FeeType.objects.create(name="Tuition Fee", amount=35000.00, level=self.level)

    def test_activate_session_sets_active_session_and_term(self):
        from finance.models import StudentFee

        self.client.force_authenticate(user=self.admin)
        url = reverse('academicyear-set-current', kwargs={'pk': self.year2.id})
        res = self.client.post(url, {'resumption_date': '2026-09-15'})
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        self.year1.refresh_from_db()
        self.year2.refresh_from_db()
        self.term1.refresh_from_db()
        self.term2_1.refresh_from_db()

        self.assertFalse(self.year1.is_current)
        self.assertTrue(self.year2.is_current)
        self.assertFalse(self.term1.is_current)
        self.assertTrue(self.term2_1.is_current)
        self.assertEqual(str(self.term2_1.resumption_date), '2026-09-15')

        # Check fee auto-generation
        sf = StudentFee.objects.filter(student=self.student, term=self.term2_1).first()
        self.assertIsNotNone(sf)
        self.assertEqual(sf.fee_type, self.fee_type)

    def test_lesson_material_filtered_by_term(self):
        from academics.models import Subject, LessonMaterial
        subj = Subject.objects.create(name="Science", code="SCI-SESS", level=self.level)

        mat1 = LessonMaterial.objects.create(
            teacher=self.teacher, school_class=self.school_class, subject=subj,
            term=self.term1, week="Week 1", topic="Plants", objectives="Learn plants", status="approved"
        )
        mat2 = LessonMaterial.objects.create(
            teacher=self.teacher, school_class=self.school_class, subject=subj,
            term=self.term2_1, week="Week 1", topic="Animals", objectives="Learn animals", status="approved"
        )

        self.client.force_authenticate(user=self.admin)
        url = reverse('lessonmaterial-list')

        res_term1 = self.client.get(f"{url}?term={self.term1.id}")
        self.assertEqual(res_term1.status_code, status.HTTP_200_OK)
        results1 = res_term1.data.get('results', res_term1.data)
        self.assertEqual(len(results1), 1)
        self.assertEqual(results1[0]['id'], str(mat1.id))

        res_term2 = self.client.get(f"{url}?term={self.term2_1.id}")
        self.assertEqual(res_term2.status_code, status.HTTP_200_OK)
        results2 = res_term2.data.get('results', res_term2.data)
        self.assertEqual(len(results2), 1)
        self.assertEqual(results2[0]['id'], str(mat2.id))


class AcademicsPermissionAndGradingTests(APITestCase):
    def setUp(self):
        from academics.models import ClassLevel, SchoolClass, Subject, AssessmentType, Assessment, StudentScore
        from accounts.models import StudentProfile

        self.year = AcademicYear.objects.create(
            name="2026/2027", start_date="2026-09-01", end_date="2027-07-20", is_current=True
        )
        self.term = Term.objects.create(
            academic_year=self.year, name="1st Term", start_date="2026-09-01", end_date="2026-12-15", is_current=True
        )
        self.level = ClassLevel.objects.create(name="Primary 2", numeric_level=2)
        self.teacher_a = User.objects.create_user(
            email="teach_a@test.com", username="teach_a", password="password123", role="teacher",
            first_name="Teach", last_name="A"
        )
        self.teacher_b = User.objects.create_user(
            email="teach_b@test.com", username="teach_b", password="password123", role="teacher",
            first_name="Teach", last_name="B"
        )
        self.class_a = SchoolClass.objects.create(
            name="Primary 2A", level=self.level, teacher=self.teacher_a, academic_year=self.year
        )
        self.subject = Subject.objects.create(name="Maths", code="MTH-PERM", level=self.level)
        self.ass_type = AssessmentType.objects.create(name="CA 1", max_score=40, weight=40)
        self.assessment = Assessment.objects.create(
            name="CA 1", assessment_type=self.ass_type, school_class=self.class_a, subject=self.subject, term=self.term
        )
        self.student = User.objects.create_user(
            email="stud_perm@test.com", username="stud_perm", password="password123", role="student",
            first_name="Stud", last_name="Perm"
        )
        StudentProfile.objects.create(user=self.student, admission_number="ADM-PERM-1", current_class=self.class_a)
        self.student2 = User.objects.create_user(
            email="stud_perm2@test.com", username="stud_perm2", password="password123", role="student",
            first_name="Stud2", last_name="Perm"
        )
        StudentProfile.objects.create(user=self.student2, admission_number="ADM-PERM-2", current_class=self.class_a)
        self.parent = User.objects.create_user(
            email="par_perm@test.com", username="par_perm", password="password123", role="parent",
            first_name="Par", last_name="Perm"
        )
        self.score = StudentScore.objects.create(student=self.student, assessment=self.assessment, score_obtained=30)

    def test_student_and_parent_cannot_write_academics_viewsets(self):
        for actor in (self.student, self.parent):
            self.client.force_authenticate(user=actor)
            self.assertEqual(
                self.client.post(reverse('classlevel-list'), {'name': 'Hack Level', 'numeric_level': 99}).status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.assertEqual(
                self.client.post(reverse('subject-list'), {'name': 'Hack', 'code': 'HCK', 'level': self.level.id}).status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.assertEqual(
                self.client.post(reverse('studentscore-list'), {
                    'student': self.student.id, 'assessment': self.assessment.id, 'score_obtained': 40
                }).status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.assertEqual(
                self.client.post(reverse('studentscore-bulk-record'), {'school_class': self.class_a.id}).status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.assertEqual(
                self.client.post(reverse('reportcard-list'), {
                    'student': self.student.id, 'term': self.term.id, 'is_published': True
                }).status_code,
                status.HTTP_403_FORBIDDEN,
            )

    def test_teacher_cannot_modify_another_teachers_class_score(self):
        self.client.force_authenticate(user=self.teacher_b)
        res_patch = self.client.patch(
            reverse('studentscore-detail', kwargs={'pk': self.score.id}),
            {'score_obtained': 39}
        )
        self.assertEqual(res_patch.status_code, status.HTTP_404_NOT_FOUND)
        self.score.refresh_from_db()
        self.assertEqual(self.score.score_obtained, 30)

        res_post = self.client.post(reverse('studentscore-list'), {
            'student': self.student2.id, 'assessment': self.assessment.id, 'score_obtained': 39
        })
        self.assertEqual(res_post.status_code, status.HTTP_403_FORBIDDEN)

    def test_grading_scale_endpoint_returns_unified_scale(self):
        res = self.client.get(reverse('grading_scale'))
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['scale'][0]['grade'], 'A')
        self.assertEqual(res.data['scale'][0]['min_score'], 75)


class PublishedResultLockingTests(APITestCase):
    """M2-ACD-001: Published report cards & scores are immutable until explicitly reopened with audit."""

    def setUp(self):
        from datetime import date
        from academics.models import ClassLevel, SchoolClass, Subject, AssessmentType, Assessment, StudentScore
        from accounts.models import StudentProfile
        from tenants.models import School, SchoolBranding, SchoolRole, seed_default_roles_for_school

        self.school_a = School.objects.create(name="Alpha Results", slug="alpha-res", status="active")
        self.school_b = School.objects.create(name="Beta Results", slug="beta-res", status="active")
        SchoolBranding.objects.create(school=self.school_a)
        SchoolBranding.objects.create(school=self.school_b)
        seed_default_roles_for_school(self.school_a)
        seed_default_roles_for_school(self.school_b)

        bursar_role = SchoolRole.objects.get(school=self.school_a, slug="bursar")
        exam_role = SchoolRole.objects.get(school=self.school_a, slug="exam-officer")
        teacher_role = SchoolRole.objects.get(school=self.school_a, slug="class-teacher")

        self.admin_a = User.objects.create_user(
            email="admin_a@res.edu", username="admin_a_res", password="Password123!",
            first_name="Admin", last_name="A", role="admin", is_staff=True, school=self.school_a,
        )
        self.admin_b = User.objects.create_user(
            email="admin_b@res.edu", username="admin_b_res", password="Password123!",
            first_name="Admin", last_name="B", role="admin", is_staff=True, school=self.school_b,
        )
        self.bursar_a = User.objects.create_user(
            email="bursar_a@res.edu", username="bursar_a_res", password="Password123!",
            first_name="Bursar", last_name="A", role="admin", is_staff=True,
            school=self.school_a, school_role=bursar_role,
        )
        self.exam_officer_a = User.objects.create_user(
            email="exam_a@res.edu", username="exam_a_res", password="Password123!",
            first_name="Exam", last_name="Officer", role="teacher",
            school=self.school_a, school_role=exam_role,
        )
        self.teacher_a = User.objects.create_user(
            email="teacher_a@res.edu", username="teacher_a_res", password="Password123!",
            first_name="Teacher", last_name="A", role="teacher",
            school=self.school_a, school_role=teacher_role,
        )
        self.student_a = User.objects.create_user(
            email="student_a@res.edu", username="student_a_res", password="Password123!",
            first_name="Pupil", last_name="A", role="student", school=self.school_a,
        )

        self.year_a = AcademicYear.objects.create(
            school=self.school_a, name="2026/2027", start_date=date(2026, 9, 1), end_date=date(2027, 7, 31), is_current=True
        )
        self.term_a = Term.objects.create(
            academic_year=self.year_a, name="1st Term", start_date=date(2026, 9, 1), end_date=date(2026, 12, 15), is_current=True
        )
        self.level_a = ClassLevel.objects.create(school=self.school_a, name="Primary 1", numeric_level=1)
        self.class_a = SchoolClass.objects.create(
            school=self.school_a, name="Primary 1A", level=self.level_a, teacher=self.teacher_a, academic_year=self.year_a
        )
        StudentProfile.objects.create(user=self.student_a, admission_number="ADM-RES-1", current_class=self.class_a)

        self.subject_a = Subject.objects.create(school=self.school_a, name="English", code="ENG-R1", level=self.level_a)
        self.ass_type_1 = AssessmentType.objects.create(school=self.school_a, name="CA 1", max_score=40, weight=40)
        self.ass_type_2 = AssessmentType.objects.create(school=self.school_a, name="Exam", max_score=60, weight=60)
        self.assessment_1 = Assessment.objects.create(
            name="CA 1", assessment_type=self.ass_type_1, school_class=self.class_a, subject=self.subject_a, term=self.term_a
        )
        self.assessment_2 = Assessment.objects.create(
            name="Exam", assessment_type=self.ass_type_2, school_class=self.class_a, subject=self.subject_a, term=self.term_a
        )
        self.score = StudentScore.objects.create(student=self.student_a, assessment=self.assessment_1, score_obtained=32)
        self.report_card = ReportCard.objects.create(
            student=self.student_a, term=self.term_a, teacher_remarks="Good", admin_remarks="Well done", is_published=True
        )

    def test_published_report_card_and_scores_cannot_be_silently_mutated_or_deleted(self):
        rc_detail = reverse('reportcard-detail', kwargs={'pk': self.report_card.id})
        score_detail = reverse('studentscore-detail', kwargs={'pk': self.score.id})

        # Admin & teacher both blocked from PATCH/DELETE on published report card
        for actor in (self.admin_a, self.teacher_a):
            self.client.force_authenticate(user=actor)
            res_patch = self.client.patch(rc_detail, {'teacher_remarks': 'Silent edit'}, format='json')
            self.assertEqual(res_patch.status_code, status.HTTP_400_BAD_REQUEST)

        self.client.force_authenticate(user=self.admin_a)
        self.assertEqual(self.client.delete(rc_detail).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            self.client.patch(rc_detail, {'is_published': False}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Bulk publish cannot overwrite already-published report card
        bulk_rc = self.client.post(reverse('reportcard-bulk-comment-and-publish'), {
            'term': str(self.term_a.id),
            'records': [{'student_id': str(self.student_a.id), 'admin_remarks': 'Overwrite', 'is_published': True}],
        }, format='json')
        self.assertEqual(bulk_rc.status_code, status.HTTP_400_BAD_REQUEST)

        # Underlying scores cannot be created, updated, deleted, or bulk-recorded
        self.assertEqual(
            self.client.post(reverse('studentscore-list'), {
                'student': str(self.student_a.id), 'assessment': str(self.assessment_2.id), 'score_obtained': 55
            }, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.patch(score_detail, {'score_obtained': 40}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(self.client.delete(score_detail).status_code, status.HTTP_400_BAD_REQUEST)

        bulk_scores = self.client.post(reverse('studentscore-bulk-record'), {
            'school_class': str(self.class_a.id),
            'subject': str(self.subject_a.id),
            'assessment_type': str(self.ass_type_1.id),
            'term': str(self.term_a.id),
            'records': [{'student_id': str(self.student_a.id), 'score_obtained': 40}],
        }, format='json')
        self.assertEqual(bulk_scores.status_code, status.HTTP_400_BAD_REQUEST)

        self.score.refresh_from_db()
        self.assertEqual(self.score.score_obtained, 32)

    def test_reopen_requires_reports_publish_permission_reason_and_same_tenant(self):
        from rest_framework_simplejwt.tokens import RefreshToken
        from tenants.models import ActivityAuditLog

        reopen_url = reverse('reportcard-reopen', kwargs={'pk': self.report_card.id})

        # Unauthorized roles (Class Teacher & Bursar without reports.publish) -> 403
        for unauth in (self.teacher_a, self.bursar_a):
            self.client.force_authenticate(user=unauth)
            res = self.client.post(reopen_url, {'reason': 'Trying to reopen'}, format='json')
            self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        # Cross-tenant Admin B -> 404
        self.client.force_authenticate(user=self.admin_b)
        res_cross = self.client.post(reopen_url, {'reason': 'Cross-school probe'}, format='json')
        self.assertEqual(res_cross.status_code, status.HTTP_404_NOT_FOUND)
        self.report_card.refresh_from_db()
        self.assertTrue(self.report_card.is_published)

        # Authorized Exam Officer (has reports.publish) without reason -> 400
        self.client.force_authenticate(user=None)
        exam_token = str(RefreshToken.for_user(self.exam_officer_a).access_token)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {exam_token}')
        res_no_reason = self.client.post(reopen_url, {'reason': '   '}, format='json')
        self.assertEqual(res_no_reason.status_code, status.HTTP_400_BAD_REQUEST)

        # Authorized Exam Officer with reason -> 200, unlocks & writes REOPEN audit log
        res_ok = self.client.post(reopen_url, {'reason': 'Correcting English CA1 transcription error'}, format='json')
        self.assertEqual(res_ok.status_code, status.HTTP_200_OK)
        self.report_card.refresh_from_db()
        self.assertFalse(self.report_card.is_published)

        audit = ActivityAuditLog.objects.filter(action='REOPEN', path=reopen_url).order_by('-timestamp').first()
        self.assertIsNotNone(audit)
        self.assertEqual(audit.actor_id, self.exam_officer_a.id)
        self.assertEqual(audit.metadata.get('reason'), 'Correcting English CA1 transcription error')
        self.assertEqual(audit.metadata.get('report_card_id'), str(self.report_card.id))

        # Reopening again when already unpublished -> 400
        res_again = self.client.post(reopen_url, {'reason': 'Duplicate'}, format='json')
        self.assertEqual(res_again.status_code, status.HTTP_400_BAD_REQUEST)

        # Underlying score is now editable again
        self.client.credentials()
        self.client.force_authenticate(user=self.teacher_a)
        res_edit = self.client.patch(
            reverse('studentscore-detail', kwargs={'pk': self.score.id}),
            {'score_obtained': 36},
            format='json',
        )
        self.assertEqual(res_edit.status_code, status.HTTP_200_OK)
        self.score.refresh_from_db()
        self.assertEqual(self.score.score_obtained, 36)


class ScoreBoundsAndAssessmentValidationTests(APITestCase):
    """M2-ACD-002: Score bounds, dynamic assessment weights, class/school context, bulk atomicity & concurrency."""

    def setUp(self):
        from datetime import date
        from decimal import Decimal
        from academics.models import ClassLevel, SchoolClass, Subject, AssessmentType, Assessment, StudentScore
        from accounts.models import StudentProfile
        from tenants.models import School, SchoolBranding, seed_default_roles_for_school

        self.school_a = School.objects.create(name="Alpha Scores", slug="alpha-scr", status="active")
        self.school_b = School.objects.create(name="Beta Scores", slug="beta-scr", status="active")
        SchoolBranding.objects.create(school=self.school_a)
        SchoolBranding.objects.create(school=self.school_b)
        seed_default_roles_for_school(self.school_a)
        seed_default_roles_for_school(self.school_b)

        self.admin_a = User.objects.create_user(
            email="admin_a@scr.edu", username="admin_a_scr", password="Password123!",
            first_name="Admin", last_name="A", role="admin", is_staff=True, school=self.school_a,
        )
        self.admin_b = User.objects.create_user(
            email="admin_b@scr.edu", username="admin_b_scr", password="Password123!",
            first_name="Admin", last_name="B", role="admin", is_staff=True, school=self.school_b,
        )
        self.teacher_a = User.objects.create_user(
            email="teacher_a@scr.edu", username="teacher_a_scr", password="Password123!",
            first_name="Teacher", last_name="A", role="teacher", school=self.school_a,
        )

        self.year_a = AcademicYear.objects.create(
            school=self.school_a, name="2026/2027", start_date=date(2026, 9, 1), end_date=date(2027, 7, 31), is_current=True
        )
        self.year_a_old = AcademicYear.objects.create(
            school=self.school_a, name="2025/2026", start_date=date(2025, 9, 1), end_date=date(2026, 7, 31), is_current=False
        )
        self.term_a = Term.objects.create(
            academic_year=self.year_a, name="1st Term", start_date=date(2026, 9, 1), end_date=date(2026, 12, 15), is_current=True
        )
        self.term_a_old = Term.objects.create(
            academic_year=self.year_a_old, name="1st Term", start_date=date(2025, 9, 1), end_date=date(2025, 12, 15), is_current=False
        )
        self.year_b = AcademicYear.objects.create(
            school=self.school_b, name="2026/2027", start_date=date(2026, 9, 1), end_date=date(2027, 7, 31), is_current=True
        )
        self.term_b = Term.objects.create(
            academic_year=self.year_b, name="1st Term", start_date=date(2026, 9, 1), end_date=date(2026, 12, 15), is_current=True
        )

        self.lvl_a1 = ClassLevel.objects.create(school=self.school_a, name="Primary 1", numeric_level=1)
        self.lvl_a2 = ClassLevel.objects.create(school=self.school_a, name="Primary 2", numeric_level=2)
        self.lvl_b1 = ClassLevel.objects.create(school=self.school_b, name="Primary 1", numeric_level=1)

        self.class_a1 = SchoolClass.objects.create(
            school=self.school_a, name="Primary 1A", level=self.lvl_a1, teacher=self.teacher_a, academic_year=self.year_a
        )
        self.class_a2 = SchoolClass.objects.create(
            school=self.school_a, name="Primary 2A", level=self.lvl_a2, academic_year=self.year_a
        )
        self.class_b1 = SchoolClass.objects.create(
            school=self.school_b, name="Primary 1B", level=self.lvl_b1, academic_year=self.year_b
        )

        self.student_a1 = User.objects.create_user(
            email="sa1@scr.edu", username="sa1_scr", password="Password123!",
            first_name="Ada", last_name="A1", role="student", school=self.school_a,
        )
        self.student_a1_other = User.objects.create_user(
            email="sa1b@scr.edu", username="sa1b_scr", password="Password123!",
            first_name="Chidi", last_name="A1", role="student", school=self.school_a,
        )
        self.student_a2 = User.objects.create_user(
            email="sa2@scr.edu", username="sa2_scr", password="Password123!",
            first_name="Tunde", last_name="A2", role="student", school=self.school_a,
        )
        self.student_b1 = User.objects.create_user(
            email="sb1@scr.edu", username="sb1_scr", password="Password123!",
            first_name="Bola", last_name="B1", role="student", school=self.school_b,
        )

        StudentProfile.objects.create(user=self.student_a1, admission_number="SCR-A1-1", current_class=self.class_a1)
        StudentProfile.objects.create(user=self.student_a1_other, admission_number="SCR-A1-2", current_class=self.class_a1)
        StudentProfile.objects.create(user=self.student_a2, admission_number="SCR-A2-1", current_class=self.class_a2)
        StudentProfile.objects.create(user=self.student_b1, admission_number="SCR-B1-1", current_class=self.class_b1)

        self.subject_a1 = Subject.objects.create(school=self.school_a, name="Math P1", code="MTH-A1", level=self.lvl_a1)
        self.subject_a2 = Subject.objects.create(school=self.school_a, name="Math P2", code="MTH-A2", level=self.lvl_a2)
        self.subject_b1 = Subject.objects.create(school=self.school_b, name="Math B1", code="MTH-B1", level=self.lvl_b1)

        self.at_a_proj = AssessmentType.objects.create(school=self.school_a, name="Project", max_score=25, weight=Decimal("25.00"))
        self.at_b_exam = AssessmentType.objects.create(school=self.school_b, name="Final", max_score=70, weight=Decimal("70.00"))

        self.assessment_a = Assessment.objects.create(
            name="Project 1", assessment_type=self.at_a_proj, school_class=self.class_a1, subject=self.subject_a1, term=self.term_a
        )
        self.assessment_b = Assessment.objects.create(
            name="Final B", assessment_type=self.at_b_exam, school_class=self.class_b1, subject=self.subject_b1, term=self.term_b
        )

    def test_score_bounds_negative_above_max_and_exact_max(self):
        self.client.force_authenticate(user=self.teacher_a)
        scores_url = reverse('studentscore-list')

        # Negative score rejected
        res_neg = self.client.post(scores_url, {
            'student': str(self.student_a1.id), 'assessment': str(self.assessment_a.id), 'score_obtained': '-1.00'
        }, format='json')
        self.assertEqual(res_neg.status_code, status.HTTP_400_BAD_REQUEST)

        # Score above max (25) rejected
        res_over = self.client.post(scores_url, {
            'student': str(self.student_a1.id), 'assessment': str(self.assessment_a.id), 'score_obtained': '25.50'
        }, format='json')
        self.assertEqual(res_over.status_code, status.HTTP_400_BAD_REQUEST)

        # Score equal to max (25) accepted
        res_exact = self.client.post(scores_url, {
            'student': str(self.student_a1.id), 'assessment': str(self.assessment_a.id), 'score_obtained': '25.00'
        }, format='json')
        self.assertEqual(res_exact.status_code, status.HTTP_201_CREATED)

        # Score equal to 0 accepted
        res_zero = self.client.post(scores_url, {
            'student': str(self.student_a1_other.id), 'assessment': str(self.assessment_a.id), 'score_obtained': '0.00'
        }, format='json')
        self.assertEqual(res_zero.status_code, status.HTTP_201_CREATED)

    def test_assessment_max_score_and_dynamic_weight_validation(self):
        self.client.force_authenticate(user=self.admin_a)
        url = reverse('assessmenttype-list')

        # Zero and negative max_score rejected
        self.assertEqual(
            self.client.post(url, {'name': 'ZeroMax', 'max_score': 0, 'weight': '10.00'}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(url, {'name': 'NegMax', 'max_score': -20, 'weight': '10.00'}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Zero, negative, >100, and cumulative >100% weights rejected (School A already has 25%)
        for bad_w in ('0.00', '-5.00', '101.00', '80.00'):
            res = self.client.post(url, {'name': f'BadW-{bad_w}', 'max_score': 50, 'weight': bad_w}, format='json')
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, f'Expected 400 for weight={bad_w}')

        # Valid dynamic non-CA/Exam split: 25% (existing) + 25% + 50% = 100% accepted
        self.assertEqual(
            self.client.post(url, {'name': 'Midterm Lab', 'max_score': 50, 'weight': '25.00'}, format='json').status_code,
            status.HTTP_201_CREATED,
        )
        self.assertEqual(
            self.client.post(url, {'name': 'Portfolio', 'max_score': 100, 'weight': '50.00'}, format='json').status_code,
            status.HTTP_201_CREATED,
        )

        # School B configures its own independent 30% + 70% = 100% without interference from School A
        self.client.force_authenticate(user=self.admin_b)
        self.assertEqual(
            self.client.post(url, {'name': 'Continuous', 'max_score': 30, 'weight': '30.00'}, format='json').status_code,
            status.HTTP_201_CREATED,
        )

    def test_student_class_school_and_assessment_context_validation(self):
        self.client.force_authenticate(user=self.admin_a)
        scores_url = reverse('studentscore-list')
        assessments_url = reverse('assessment-list')

        # Student from another class in same school rejected
        res_other_cls = self.client.post(scores_url, {
            'student': str(self.student_a2.id), 'assessment': str(self.assessment_a.id), 'score_obtained': '20.00'
        }, format='json')
        self.assertEqual(res_other_cls.status_code, status.HTTP_400_BAD_REQUEST)

        # Student from another school rejected
        res_other_school = self.client.post(scores_url, {
            'student': str(self.student_b1.id), 'assessment': str(self.assessment_a.id), 'score_obtained': '20.00'
        }, format='json')
        self.assertEqual(res_other_school.status_code, status.HTTP_400_BAD_REQUEST)

        # Assessment from another school rejected
        res_cross_ass = self.client.post(scores_url, {
            'student': str(self.student_a1.id), 'assessment': str(self.assessment_b.id), 'score_obtained': '20.00'
        }, format='json')
        self.assertEqual(res_cross_ass.status_code, status.HTTP_400_BAD_REQUEST)

        # Assessment with mismatched term academic year rejected
        res_bad_term = self.client.post(assessments_url, {
            'name': 'Wrong Year', 'assessment_type': str(self.at_a_proj.id),
            'school_class': str(self.class_a1.id), 'subject': str(self.subject_a1.id), 'term': str(self.term_a_old.id),
        }, format='json')
        self.assertEqual(res_bad_term.status_code, status.HTTP_400_BAD_REQUEST)

        # Assessment with subject from wrong class level rejected
        res_bad_subj = self.client.post(assessments_url, {
            'name': 'Wrong Level Subj', 'assessment_type': str(self.at_a_proj.id),
            'school_class': str(self.class_a1.id), 'subject': str(self.subject_a2.id), 'term': str(self.term_a.id),
        }, format='json')
        self.assertEqual(res_bad_subj.status_code, status.HTTP_400_BAD_REQUEST)

    def test_invalid_bulk_submission_creates_no_partial_writes(self):
        from academics.models import StudentScore
        self.client.force_authenticate(user=self.teacher_a)
        bulk_url = reverse('studentscore-bulk-record')

        # Batch has 1 valid record + 1 score above max -> entire batch rejected, 0 rows written
        res_over = self.client.post(bulk_url, {
            'school_class': str(self.class_a1.id),
            'subject': str(self.subject_a1.id),
            'assessment_type': str(self.at_a_proj.id),
            'term': str(self.term_a.id),
            'records': [
                {'student_id': str(self.student_a1.id), 'score_obtained': '20.00'},
                {'student_id': str(self.student_a1_other.id), 'score_obtained': '30.00'},
            ],
        }, format='json')
        self.assertEqual(res_over.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(StudentScore.objects.filter(assessment__school_class=self.class_a1).count(), 0)

        # Batch has 1 valid record + 1 student from another class -> 0 rows written
        res_cls = self.client.post(bulk_url, {
            'school_class': str(self.class_a1.id),
            'subject': str(self.subject_a1.id),
            'assessment_type': str(self.at_a_proj.id),
            'term': str(self.term_a.id),
            'records': [
                {'student_id': str(self.student_a1.id), 'score_obtained': '20.00'},
                {'student_id': str(self.student_a2.id), 'score_obtained': '15.00'},
            ],
        }, format='json')
        self.assertEqual(res_cls.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(StudentScore.objects.filter(assessment__school_class=self.class_a1).count(), 0)

        # Valid bulk submission succeeds atomically
        res_ok = self.client.post(bulk_url, {
            'school_class': str(self.class_a1.id),
            'subject': str(self.subject_a1.id),
            'assessment_type': str(self.at_a_proj.id),
            'term': str(self.term_a.id),
            'records': [
                {'student_id': str(self.student_a1.id), 'score_obtained': '25.00'},
                {'student_id': str(self.student_a1_other.id), 'score_obtained': '18.50'},
            ],
        }, format='json')
        self.assertEqual(res_ok.status_code, status.HTTP_200_OK)
        self.assertEqual(StudentScore.objects.filter(assessment__school_class=self.class_a1).count(), 2)

    def test_concurrent_publication_and_score_update_preserves_integrity(self):
        """
        Simulate a concurrent publish winning the lock right before a score update commits:
        `perform_update` re-checks `ReportCard` under `select_for_update()` inside `transaction.atomic()`
        and rejects the stale score write.
        """
        from unittest.mock import patch
        from academics.models import StudentScore
        from academics.views import StudentScoreViewSet

        score = StudentScore.objects.create(student=self.student_a1, assessment=self.assessment_a, score_obtained=15)
        rc = ReportCard.objects.create(student=self.student_a1, term=self.term_a, is_published=False)

        original_lock = StudentScoreViewSet._lock_students

        def _publish_right_before_lock(view_self, student_ids):
            # Simulate concurrent transaction publishing the report card just before score update locks
            ReportCard.objects.filter(pk=rc.pk).update(is_published=True)
            return original_lock(view_self, student_ids)

        self.client.force_authenticate(user=self.teacher_a)
        with patch.object(StudentScoreViewSet, '_lock_students', _publish_right_before_lock):
            res = self.client.patch(
                reverse('studentscore-detail', kwargs={'pk': score.id}),
                {'score_obtained': '22.00'},
                format='json',
            )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        score.refresh_from_db()
        self.assertEqual(score.score_obtained, 15)


class ReportCardCalculationAndPublicationTests(APITestCase):
    """M2-ACD-003: Weighted Decimal calculations, exact 100% weight & score completeness gates, atomicity & concurrency."""

    def setUp(self):
        from datetime import date
        from decimal import Decimal
        from academics.models import ClassLevel, SchoolClass, Subject, AssessmentType, Assessment, StudentScore
        from accounts.models import StudentProfile
        from tenants.models import School, SchoolBranding, SchoolRole, seed_default_roles_for_school

        self.school_a = School.objects.create(name="Alpha Calc", slug="alpha-calc", status="active")
        self.school_b = School.objects.create(name="Beta Calc", slug="beta-calc", status="active")
        SchoolBranding.objects.create(school=self.school_a)
        SchoolBranding.objects.create(school=self.school_b)
        seed_default_roles_for_school(self.school_a)
        seed_default_roles_for_school(self.school_b)

        bursar_role = SchoolRole.objects.get(school=self.school_a, slug="bursar")
        exam_role = SchoolRole.objects.get(school=self.school_a, slug="exam-officer")
        teacher_role = SchoolRole.objects.get(school=self.school_a, slug="class-teacher")

        self.admin_a = User.objects.create_user(
            email="admin_a@calc.edu", username="admin_a_calc", password="Password123!",
            first_name="Admin", last_name="A", role="admin", is_staff=True, school=self.school_a,
        )
        self.admin_b = User.objects.create_user(
            email="admin_b@calc.edu", username="admin_b_calc", password="Password123!",
            first_name="Admin", last_name="B", role="admin", is_staff=True, school=self.school_b,
        )
        self.bursar_a = User.objects.create_user(
            email="bursar_a@calc.edu", username="bursar_a_calc", password="Password123!",
            first_name="Bursar", last_name="A", role="admin", is_staff=True,
            school=self.school_a, school_role=bursar_role,
        )
        self.exam_officer_a = User.objects.create_user(
            email="exam_a@calc.edu", username="exam_a_calc", password="Password123!",
            first_name="Exam", last_name="A", role="teacher",
            school=self.school_a, school_role=exam_role,
        )
        self.teacher_a = User.objects.create_user(
            email="teacher_a@calc.edu", username="teacher_a_calc", password="Password123!",
            first_name="Teacher", last_name="A", role="teacher",
            school=self.school_a, school_role=teacher_role,
        )

        self.year_a = AcademicYear.objects.create(
            school=self.school_a, name="2026/2027", start_date=date(2026, 9, 1), end_date=date(2027, 7, 31), is_current=True
        )
        self.term_a = Term.objects.create(
            academic_year=self.year_a, name="1st Term", start_date=date(2026, 9, 1), end_date=date(2026, 12, 15), is_current=True
        )
        self.year_b = AcademicYear.objects.create(
            school=self.school_b, name="2026/2027", start_date=date(2026, 9, 1), end_date=date(2027, 7, 31), is_current=True
        )
        self.term_b = Term.objects.create(
            academic_year=self.year_b, name="1st Term", start_date=date(2026, 9, 1), end_date=date(2026, 12, 15), is_current=True
        )

        self.lvl_a = ClassLevel.objects.create(school=self.school_a, name="Primary 3", numeric_level=3)
        self.lvl_b = ClassLevel.objects.create(school=self.school_b, name="Primary 3", numeric_level=3)
        self.class_a = SchoolClass.objects.create(
            school=self.school_a, name="Primary 3A", level=self.lvl_a, teacher=self.teacher_a, academic_year=self.year_a
        )
        self.class_b = SchoolClass.objects.create(
            school=self.school_b, name="Primary 3B", level=self.lvl_b, academic_year=self.year_b
        )

        self.s1 = User.objects.create_user(
            email="s1@calc.edu", username="s1_calc", password="Password123!",
            first_name="Ada", last_name="One", role="student", school=self.school_a,
        )
        self.s2 = User.objects.create_user(
            email="s2@calc.edu", username="s2_calc", password="Password123!",
            first_name="Bola", last_name="Two", role="student", school=self.school_a,
        )
        self.s3 = User.objects.create_user(
            email="s3@calc.edu", username="s3_calc", password="Password123!",
            first_name="Chidi", last_name="Three", role="student", school=self.school_a,
        )
        self.sb = User.objects.create_user(
            email="sb@calc.edu", username="sb_calc", password="Password123!",
            first_name="Zainab", last_name="Beta", role="student", school=self.school_b,
        )
        StudentProfile.objects.create(user=self.s1, admission_number="CALC-A-1", current_class=self.class_a)
        StudentProfile.objects.create(user=self.s2, admission_number="CALC-A-2", current_class=self.class_a)
        StudentProfile.objects.create(user=self.s3, admission_number="CALC-A-3", current_class=self.class_a)
        StudentProfile.objects.create(user=self.sb, admission_number="CALC-B-1", current_class=self.class_b)

        # School A: custom non-hardcoded 3-part weighting 25% + 25% + 50% = 100% with non-100 max scores
        self.subj_a = Subject.objects.create(school=self.school_a, name="Mathematics", code="MTH-C1", level=self.lvl_a)
        self.at_a1 = AssessmentType.objects.create(school=self.school_a, name="Lab", max_score=20, weight=Decimal("25.00"))
        self.at_a2 = AssessmentType.objects.create(school=self.school_a, name="Quiz", max_score=40, weight=Decimal("25.00"))
        self.at_a3 = AssessmentType.objects.create(school=self.school_a, name="Project", max_score=50, weight=Decimal("50.00"))

        self.ass_a1 = Assessment.objects.create(name="Lab 1", assessment_type=self.at_a1, school_class=self.class_a, subject=self.subj_a, term=self.term_a)
        self.ass_a2 = Assessment.objects.create(name="Quiz 1", assessment_type=self.at_a2, school_class=self.class_a, subject=self.subj_a, term=self.term_a)
        self.ass_a3 = Assessment.objects.create(name="Project 1", assessment_type=self.at_a3, school_class=self.class_a, subject=self.subj_a, term=self.term_a)

        # School B: independent 30% + 70% = 100%
        self.subj_b = Subject.objects.create(school=self.school_b, name="Science", code="SCI-B1", level=self.lvl_b)
        self.at_b1 = AssessmentType.objects.create(school=self.school_b, name="Continuous", max_score=30, weight=Decimal("30.00"))
        self.at_b2 = AssessmentType.objects.create(school=self.school_b, name="Final", max_score=70, weight=Decimal("70.00"))
        self.ass_b1 = Assessment.objects.create(name="Cont 1", assessment_type=self.at_b1, school_class=self.class_b, subject=self.subj_b, term=self.term_b)
        self.ass_b2 = Assessment.objects.create(name="Final 1", assessment_type=self.at_b2, school_class=self.class_b, subject=self.subj_b, term=self.term_b)

        # Complete scores for s1: (15/20)*25 + (36/40)*25 + (45/50)*50 = 18.75 + 22.50 + 45.00 = 86.25
        self.sc_s1_1 = StudentScore.objects.create(student=self.s1, assessment=self.ass_a1, score_obtained=Decimal("15.00"))
        self.sc_s1_2 = StudentScore.objects.create(student=self.s1, assessment=self.ass_a2, score_obtained=Decimal("36.00"))
        self.sc_s1_3 = StudentScore.objects.create(student=self.s1, assessment=self.ass_a3, score_obtained=Decimal("45.00"))

        # Complete tied scores for s2 (= 86.25) and lower for s3 (= 50.00)
        StudentScore.objects.create(student=self.s2, assessment=self.ass_a1, score_obtained=Decimal("15.00"))
        StudentScore.objects.create(student=self.s2, assessment=self.ass_a2, score_obtained=Decimal("36.00"))
        StudentScore.objects.create(student=self.s2, assessment=self.ass_a3, score_obtained=Decimal("45.00"))

        StudentScore.objects.create(student=self.s3, assessment=self.ass_a1, score_obtained=Decimal("10.00"))
        StudentScore.objects.create(student=self.s3, assessment=self.ass_a2, score_obtained=Decimal("20.00"))
        StudentScore.objects.create(student=self.s3, assessment=self.ass_a3, score_obtained=Decimal("25.00"))

        # School B complete scores for sb: (24/30)*30 + (56/70)*70 = 24 + 56 = 80.00
        StudentScore.objects.create(student=self.sb, assessment=self.ass_b1, score_obtained=Decimal("24.00"))
        StudentScore.objects.create(student=self.sb, assessment=self.ass_b2, score_obtained=Decimal("56.00"))

        self.rc_s1 = ReportCard.objects.create(student=self.s1, term=self.term_a, is_published=False)
        self.rc_s2 = ReportCard.objects.create(student=self.s2, term=self.term_a, is_published=False)
        self.rc_s3 = ReportCard.objects.create(student=self.s3, term=self.term_a, is_published=False)
        self.rc_sb = ReportCard.objects.create(student=self.sb, term=self.term_b, is_published=False)

    def test_weighted_calculation_custom_weights_repeatability_and_tie_ranking(self):
        from academics.services import validate_and_calculate_report_card, calculate_class_rankings

        res1 = validate_and_calculate_report_card(self.s1, self.term_a)
        res2 = validate_and_calculate_report_card(self.s1, self.term_a)
        self.assertEqual(res1, res2)
        self.assertEqual(res1['total_score'], '86.25')
        self.assertEqual(res1['average_score'], '86.25')
        self.assertEqual(res1['subjects'][0]['final_score'], '86.25')

        # Independent School B custom weights (30 + 70)
        res_b = validate_and_calculate_report_card(self.sb, self.term_b)
        self.assertEqual(res_b['total_score'], '80.00')

        # Standard competition ranking: s1 & s2 tie at rank 1, s3 is rank 3
        ranks = calculate_class_rankings(self.class_a, self.term_a)
        self.assertEqual(ranks[self.s1.id]['position'], 1)
        self.assertEqual(ranks[self.s2.id]['position'], 1)
        self.assertEqual(ranks[self.s3.id]['position'], 3)

    def test_decimal_precision_and_round_half_up(self):
        from decimal import Decimal
        from academics.models import AssessmentType, Assessment, StudentScore
        from academics.services import validate_and_calculate_report_card

        # Replace School A weights with 33.33 + 33.33 + 33.34 = 100.00 and max_score=3
        Assessment.objects.filter(school_class=self.class_a).delete()
        AssessmentType.objects.filter(school=self.school_a).delete()
        at1 = AssessmentType.objects.create(school=self.school_a, name="Part 1", max_score=3, weight=Decimal("33.33"))
        at2 = AssessmentType.objects.create(school=self.school_a, name="Part 2", max_score=3, weight=Decimal("33.33"))
        at3 = AssessmentType.objects.create(school=self.school_a, name="Part 3", max_score=3, weight=Decimal("33.34"))
        a1 = Assessment.objects.create(name="P1", assessment_type=at1, school_class=self.class_a, subject=self.subj_a, term=self.term_a)
        a2 = Assessment.objects.create(name="P2", assessment_type=at2, school_class=self.class_a, subject=self.subj_a, term=self.term_a)
        a3 = Assessment.objects.create(name="P3", assessment_type=at3, school_class=self.class_a, subject=self.subj_a, term=self.term_a)

        # (1/3)*33.33 + (1/3)*33.33 + (1/3)*33.34 = 11.11 + 11.11 + 11.113333... = 33.333333... -> 33.33
        StudentScore.objects.create(student=self.s1, assessment=a1, score_obtained=Decimal("1.00"))
        StudentScore.objects.create(student=self.s1, assessment=a2, score_obtained=Decimal("1.00"))
        StudentScore.objects.create(student=self.s1, assessment=a3, score_obtained=Decimal("1.00"))
        res = validate_and_calculate_report_card(self.s1, self.term_a)
        self.assertEqual(res['total_score'], '33.33')

        # Exact half-up check: (2/3)*33.33 + (2/3)*33.33 + (2/3)*33.34 = 66.66666... -> 66.67
        StudentScore.objects.filter(student=self.s1).update(score_obtained=Decimal("2.00"))
        res_up = validate_and_calculate_report_card(self.s1, self.term_a)
        self.assertEqual(res_up['total_score'], '66.67')

    def test_weights_below_or_above_100_block_publication_and_exact_100_permits(self):
        from decimal import Decimal
        from academics.models import AssessmentType

        self.client.force_authenticate(user=self.admin_a)
        detail_url = reverse('reportcard-detail', kwargs={'pk': self.rc_s1.id})

        # Below 100%: change Project weight from 50 -> 40 (total 90%)
        AssessmentType.objects.filter(pk=self.at_a3.pk).update(weight=Decimal("40.00"))
        res_low = self.client.patch(detail_url, {'is_published': True}, format='json')
        self.assertEqual(res_low.status_code, status.HTTP_400_BAD_REQUEST)
        self.rc_s1.refresh_from_db()
        self.assertFalse(self.rc_s1.is_published)

        # Above 100%: change Project weight to 60 (total 110%)
        AssessmentType.objects.filter(pk=self.at_a3.pk).update(weight=Decimal("60.00"))
        res_high = self.client.patch(detail_url, {'is_published': True}, format='json')
        self.assertEqual(res_high.status_code, status.HTTP_400_BAD_REQUEST)
        self.rc_s1.refresh_from_db()
        self.assertFalse(self.rc_s1.is_published)

        # Exactly 100%: restore Project weight to 50 -> publication succeeds
        AssessmentType.objects.filter(pk=self.at_a3.pk).update(weight=Decimal("50.00"))
        res_ok = self.client.patch(detail_url, {'is_published': True, 'admin_remarks': 'Verified'}, format='json')
        self.assertEqual(res_ok.status_code, status.HTTP_200_OK)
        self.assertEqual(res_ok.data['calculated_results']['total_score'], '86.25')
        self.assertEqual(res_ok.data['class_position'], 1)
        self.rc_s1.refresh_from_db()
        self.assertTrue(self.rc_s1.is_published)

        # Published report card remains immutable and authorized reopen still works
        self.assertEqual(
            self.client.patch(detail_url, {'admin_remarks': 'Silent edit'}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        reopen_url = reverse('reportcard-reopen', kwargs={'pk': self.rc_s1.id})
        self.assertEqual(
            self.client.post(reopen_url, {'reason': 'Post-pub audit check'}, format='json').status_code,
            status.HTTP_200_OK,
        )
        self.rc_s1.refresh_from_db()
        self.assertFalse(self.rc_s1.is_published)

    def test_missing_scores_invalid_bounds_and_atomic_bulk_publication(self):
        from decimal import Decimal
        from academics.models import StudentScore

        self.client.force_authenticate(user=self.admin_a)

        # Remove one required score from s2 -> s2 missing score blocks single AND bulk publication
        StudentScore.objects.filter(student=self.s2, assessment=self.ass_a3).delete()
        res_missing = self.client.patch(
            reverse('reportcard-detail', kwargs={'pk': self.rc_s2.id}),
            {'is_published': True},
            format='json',
        )
        self.assertEqual(res_missing.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('missing_scores', res_missing.data)

        # Bulk publish with s1 (valid) + s2 (missing score) -> atomic rollback, ZERO published
        res_bulk = self.client.post(reverse('reportcard-bulk-comment-and-publish'), {
            'term': str(self.term_a.id),
            'records': [
                {'student_id': str(self.s1.id), 'admin_remarks': 'Good', 'is_published': True},
                {'student_id': str(self.s2.id), 'admin_remarks': 'Incomplete', 'is_published': True},
            ],
        }, format='json')
        self.assertEqual(res_bulk.status_code, status.HTTP_400_BAD_REQUEST)
        self.rc_s1.refresh_from_db()
        self.rc_s2.refresh_from_db()
        self.assertFalse(self.rc_s1.is_published)
        self.assertFalse(self.rc_s2.is_published)

        # Out-of-bounds score injected at DB level blocks publication
        StudentScore.objects.filter(pk=self.sc_s1_1.pk).update(score_obtained=Decimal("99.00"))
        res_oob = self.client.patch(
            reverse('reportcard-detail', kwargs={'pk': self.rc_s1.id}),
            {'is_published': True},
            format='json',
        )
        self.assertEqual(res_oob.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('invalid_scores', res_oob.data)
        self.rc_s1.refresh_from_db()
        self.assertFalse(self.rc_s1.is_published)

    def test_unauthorized_and_cross_tenant_publication_blocked(self):
        detail_a = reverse('reportcard-detail', kwargs={'pk': self.rc_s1.id})
        bulk_url = reverse('reportcard-bulk-comment-and-publish')

        # Class Teacher and Bursar (without reports.publish) cannot publish
        for actor in (self.teacher_a, self.bursar_a):
            self.client.force_authenticate(user=actor)
            res_single = self.client.patch(detail_a, {'is_published': True}, format='json')
            self.assertIn(res_single.status_code, (status.HTTP_400_BAD_REQUEST, status.HTTP_403_FORBIDDEN))
            res_bulk = self.client.post(bulk_url, {
                'term': str(self.term_a.id),
                'records': [{'student_id': str(self.s1.id), 'is_published': True}],
            }, format='json')
            self.assertEqual(res_bulk.status_code, status.HTTP_403_FORBIDDEN)

        # Cross-tenant Admin B cannot publish School A's report card
        self.client.force_authenticate(user=self.admin_b)
        self.assertEqual(
            self.client.patch(detail_a, {'is_published': True}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.post(bulk_url, {
                'term': str(self.term_a.id),
                'records': [{'student_id': str(self.s1.id), 'is_published': True}],
            }, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.rc_s1.refresh_from_db()
        self.assertFalse(self.rc_s1.is_published)

    def test_concurrent_publication_and_score_update_preserves_integrity(self):
        from unittest.mock import patch
        from academics.models import StudentScore
        from academics.views import ReportCardViewSet

        # Simulate a score being deleted right before publication acquires student lock -> publication blocks
        orig_lock = ReportCardViewSet._lock_students

        def _delete_score_before_publish_lock(view_self, student_ids):
            StudentScore.objects.filter(pk=self.sc_s1_3.pk).delete()
            return orig_lock(view_self, student_ids)

        self.client.force_authenticate(user=self.admin_a)
        with patch.object(ReportCardViewSet, '_lock_students', _delete_score_before_publish_lock):
            res = self.client.patch(
                reverse('reportcard-detail', kwargs={'pk': self.rc_s1.id}),
                {'is_published': True},
                format='json',
            )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.rc_s1.refresh_from_db()
        self.assertFalse(self.rc_s1.is_published)


class ConfigurableGradingScaleTests(APITestCase):
    """M2-ACD-004: Per-school configurable grading scales, band validation, RBAC & tenant isolation."""

    def setUp(self):
        from datetime import date
        from decimal import Decimal
        from academics.models import ClassLevel, SchoolClass, Subject, AssessmentType, Assessment, StudentScore
        from accounts.models import StudentProfile
        from tenants.models import School, SchoolBranding, SchoolSettings, SchoolRole, seed_default_roles_for_school

        self.school_a = School.objects.create(name="Alpha Grading", slug="alpha-grd", status="active")
        self.school_b = School.objects.create(name="Beta Grading", slug="beta-grd", status="active")
        SchoolBranding.objects.create(school=self.school_a)
        SchoolBranding.objects.create(school=self.school_b)
        SchoolSettings.objects.create(school=self.school_a)
        SchoolSettings.objects.create(school=self.school_b)
        seed_default_roles_for_school(self.school_a)
        seed_default_roles_for_school(self.school_b)

        bursar_role = SchoolRole.objects.get(school=self.school_a, slug="bursar")
        teacher_role = SchoolRole.objects.get(school=self.school_a, slug="class-teacher")

        self.admin_a = User.objects.create_user(
            email="admin_a@grd.edu", username="admin_a_grd", password="Password123!",
            first_name="Admin", last_name="A", role="admin", is_staff=True, school=self.school_a,
        )
        self.admin_b = User.objects.create_user(
            email="admin_b@grd.edu", username="admin_b_grd", password="Password123!",
            first_name="Admin", last_name="B", role="admin", is_staff=True, school=self.school_b,
        )
        self.bursar_a = User.objects.create_user(
            email="bursar_a@grd.edu", username="bursar_a_grd", password="Password123!",
            first_name="Bursar", last_name="A", role="admin", is_staff=True,
            school=self.school_a, school_role=bursar_role,
        )
        self.teacher_a = User.objects.create_user(
            email="teacher_a@grd.edu", username="teacher_a_grd", password="Password123!",
            first_name="Teacher", last_name="A", role="teacher",
            school=self.school_a, school_role=teacher_role,
        )
        self.platform_admin = User.objects.create_superuser(
            email="plat_grd@skulify.app", username="plat_grd", password="SuperPassword123!",
            first_name="Plat", last_name="Admin", is_platform_admin=True,
        )

        # Minimal academic setup for identical 76.00 score in both schools
        self.year_a = AcademicYear.objects.create(school=self.school_a, name="2026/2027", start_date=date(2026, 9, 1), end_date=date(2027, 7, 31), is_current=True)
        self.term_a = Term.objects.create(academic_year=self.year_a, name="1st Term", start_date=date(2026, 9, 1), end_date=date(2026, 12, 15), is_current=True)
        self.year_b = AcademicYear.objects.create(school=self.school_b, name="2026/2027", start_date=date(2026, 9, 1), end_date=date(2027, 7, 31), is_current=True)
        self.term_b = Term.objects.create(academic_year=self.year_b, name="1st Term", start_date=date(2026, 9, 1), end_date=date(2026, 12, 15), is_current=True)

        lvl_a = ClassLevel.objects.create(school=self.school_a, name="Primary 4", numeric_level=4)
        lvl_b = ClassLevel.objects.create(school=self.school_b, name="Primary 4", numeric_level=4)
        cls_a = SchoolClass.objects.create(school=self.school_a, name="Primary 4A", level=lvl_a, academic_year=self.year_a)
        cls_b = SchoolClass.objects.create(school=self.school_b, name="Primary 4B", level=lvl_b, academic_year=self.year_b)

        self.sa = User.objects.create_user(email="sa@grd.edu", username="sa_grd", password="Password123!", first_name="A", last_name="Pupil", role="student", school=self.school_a)
        self.sb = User.objects.create_user(email="sb@grd.edu", username="sb_grd", password="Password123!", first_name="B", last_name="Pupil", role="student", school=self.school_b)
        StudentProfile.objects.create(user=self.sa, admission_number="GRD-A-1", current_class=cls_a)
        StudentProfile.objects.create(user=self.sb, admission_number="GRD-B-1", current_class=cls_b)

        subj_a = Subject.objects.create(school=self.school_a, name="History", code="HIS-A", level=lvl_a)
        subj_b = Subject.objects.create(school=self.school_b, name="History", code="HIS-B", level=lvl_b)
        at_a = AssessmentType.objects.create(school=self.school_a, name="Exam", max_score=100, weight=Decimal("100.00"))
        at_b = AssessmentType.objects.create(school=self.school_b, name="Exam", max_score=100, weight=Decimal("100.00"))
        ass_a = Assessment.objects.create(name="Final", assessment_type=at_a, school_class=cls_a, subject=subj_a, term=self.term_a)
        ass_b = Assessment.objects.create(name="Final", assessment_type=at_b, school_class=cls_b, subject=subj_b, term=self.term_b)
        StudentScore.objects.create(student=self.sa, assessment=ass_a, score_obtained=Decimal("76.00"))
        StudentScore.objects.create(student=self.sb, assessment=ass_b, score_obtained=Decimal("76.00"))

        self.custom_scale_a = [
            {'grade': 'A+', 'min_score': 90, 'max_score': 100, 'remark': 'Distinction', 'color': '#15803d'},
            {'grade': 'A', 'min_score': 80, 'max_score': 89, 'remark': 'Very Good', 'color': '#16a34a'},
            {'grade': 'B', 'min_score': 70, 'max_score': 79, 'remark': 'Good', 'color': '#2563eb'},
            {'grade': 'C', 'min_score': 60, 'max_score': 69, 'remark': 'Satisfactory', 'color': '#7c3aed'},
            {'grade': 'F', 'min_score': 0, 'max_score': 59, 'remark': 'Needs Improvement', 'color': '#dc2626'},
        ]

    def test_schools_configure_independent_grading_scales_and_affect_report_grades(self):
        from academics.services import validate_and_calculate_report_card
        from academics.views import calculate_grade_backend

        url = reverse('grading_scale')
        self.client.force_authenticate(user=self.admin_a)

        # Admin A configures custom scale; spoofing School B header must STILL only update School A
        res_put = self.client.put(url, {'scale': self.custom_scale_a}, format='json', HTTP_X_SCHOOL_SLUG='beta-grd')
        self.assertEqual(res_put.status_code, status.HTTP_200_OK)
        self.assertEqual(res_put.data['school_id'], str(self.school_a.id))
        self.assertEqual(res_put.data['scale'][0]['grade'], 'A+')

        # School A sees custom scale; School B still has default scale
        res_get_a = self.client.get(url, HTTP_X_SCHOOL_SLUG='beta-grd')
        self.assertEqual(res_get_a.data['scale'][0]['grade'], 'A+')

        self.client.force_authenticate(user=self.admin_b)
        res_get_b = self.client.get(url)
        self.assertEqual(res_get_b.data['scale'][0]['grade'], 'A')
        self.assertEqual(res_get_b.data['scale'][0]['min_score'], 75)

        # Identical score 76.00 -> 'B' in School A (70-79), 'A' in School B (75-100)
        self.school_a.refresh_from_db()
        self.school_b.refresh_from_db()
        self.assertEqual(calculate_grade_backend(76, school=self.school_a)['grade'], 'B')
        self.assertEqual(calculate_grade_backend(76, school=self.school_b)['grade'], 'A')

        calc_a = validate_and_calculate_report_card(self.sa, self.term_a)
        calc_b = validate_and_calculate_report_card(self.sb, self.term_b)
        self.assertEqual(calc_a['overall_grade'], 'B')
        self.assertEqual(calc_a['subjects'][0]['grade'], 'B')
        self.assertEqual(calc_b['overall_grade'], 'A')
        self.assertEqual(calc_b['subjects'][0]['grade'], 'A')

        # Clearing to [] reverts cleanly to default scale
        self.client.force_authenticate(user=self.admin_a)
        res_reset = self.client.patch(url, {'scale': []}, format='json')
        self.assertEqual(res_reset.status_code, status.HTTP_200_OK)
        self.assertEqual(res_reset.data['scale'][0]['grade'], 'A')
        self.assertEqual(res_reset.data['scale'][0]['min_score'], 75)

    def test_invalid_grading_scale_bands_rejected_on_tenant_and_platform_endpoints(self):
        url = reverse('grading_scale')
        self.client.force_authenticate(user=self.admin_a)

        invalid_scales = [
            # Overlapping bands
            [
                {'grade': 'A', 'min_score': 70, 'max_score': 100},
                {'grade': 'B', 'min_score': 0, 'max_score': 75},
            ],
            # Gap > 1
            [
                {'grade': 'A', 'min_score': 80, 'max_score': 100},
                {'grade': 'F', 'min_score': 0, 'max_score': 50},
            ],
            # Does not start at 0
            [
                {'grade': 'A', 'min_score': 50, 'max_score': 100},
                {'grade': 'F', 'min_score': 10, 'max_score': 49},
            ],
            # Does not reach 100
            [
                {'grade': 'A', 'min_score': 50, 'max_score': 95},
                {'grade': 'F', 'min_score': 0, 'max_score': 49},
            ],
            # Duplicate grade label (case-insensitive)
            [
                {'grade': 'A', 'min_score': 50, 'max_score': 100},
                {'grade': 'a', 'min_score': 0, 'max_score': 49},
            ],
            # min > max
            [
                {'grade': 'A', 'min_score': 90, 'max_score': 80},
                {'grade': 'F', 'min_score': 0, 'max_score': 79},
            ],
        ]

        for bad in invalid_scales:
            res = self.client.put(url, {'scale': bad}, format='json')
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

        # Platform settings endpoint also enforces the same validation
        self.client.force_authenticate(user=self.platform_admin)
        plat_res = self.client.patch(
            f'/api/platform/schools/{self.school_a.id}/settings/',
            {'grading_scale': invalid_scales[0]},
            format='json',
        )
        self.assertEqual(plat_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_grading_scale_update_requires_auth_and_settings_manage_permission(self):
        url = reverse('grading_scale')

        # Unauthenticated -> 401
        self.assertEqual(
            self.client.put(url, {'scale': self.custom_scale_a}, format='json').status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        # Teacher & Bursar (no settings.manage) -> 403
        for actor in (self.teacher_a, self.bursar_a):
            self.client.force_authenticate(user=actor)
            res = self.client.put(url, {'scale': self.custom_scale_a}, format='json')
            self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)


class StudentClassHistoryTests(APITestCase):
    """M2-ACD-005: StudentClassHistory preserves historical report cards, rankings & score context across rollover."""

    def setUp(self):
        from datetime import date
        from decimal import Decimal
        from academics.models import ClassLevel, SchoolClass, Subject, AssessmentType, Assessment, StudentScore
        from accounts.models import StudentProfile
        from tenants.models import School, SchoolBranding, seed_default_roles_for_school

        self.school_a = School.objects.create(name="Alpha History", slug="alpha-hist", status="active")
        self.school_b = School.objects.create(name="Beta History", slug="beta-hist", status="active")
        SchoolBranding.objects.create(school=self.school_a)
        SchoolBranding.objects.create(school=self.school_b)
        seed_default_roles_for_school(self.school_a)
        seed_default_roles_for_school(self.school_b)

        self.admin_a = User.objects.create_user(
            email="admin_a@hist.edu", username="admin_a_hist", password="Password123!",
            first_name="Admin", last_name="A", role="admin", is_staff=True, school=self.school_a,
        )
        self.admin_b = User.objects.create_user(
            email="admin_b@hist.edu", username="admin_b_hist", password="Password123!",
            first_name="Admin", last_name="B", role="admin", is_staff=True, school=self.school_b,
        )
        self.teacher_a = User.objects.create_user(
            email="teacher_a@hist.edu", username="teacher_a_hist", password="Password123!",
            first_name="Teacher", last_name="A", role="teacher", school=self.school_a,
        )
        self.parent_a = User.objects.create_user(
            email="parent_a@hist.edu", username="parent_a_hist", password="Password123!",
            first_name="Parent", last_name="A", role="parent", school=self.school_a,
        )

        self.year_2025 = AcademicYear.objects.create(
            school=self.school_a, name="2025/2026", start_date=date(2025, 9, 1), end_date=date(2026, 7, 31), is_current=True
        )
        self.term_2025 = Term.objects.create(
            academic_year=self.year_2025, name="3rd Term", start_date=date(2026, 4, 1), end_date=date(2026, 7, 20), is_current=True
        )
        self.year_2026 = AcademicYear.objects.create(
            school=self.school_a, name="2026/2027", start_date=date(2026, 9, 1), end_date=date(2027, 7, 31), is_current=False
        )

        self.lvl_1 = ClassLevel.objects.create(school=self.school_a, name="Primary 1", numeric_level=1)
        self.lvl_2 = ClassLevel.objects.create(school=self.school_a, name="Primary 2", numeric_level=2)
        self.lvl_6 = ClassLevel.objects.create(school=self.school_a, name="Primary 6", numeric_level=6)

        self.cls_p1 = SchoolClass.objects.create(
            school=self.school_a, name="Primary 1A", level=self.lvl_1, teacher=self.teacher_a, academic_year=self.year_2025
        )
        self.cls_p6 = SchoolClass.objects.create(
            school=self.school_a, name="Primary 6A", level=self.lvl_6, academic_year=self.year_2025
        )

        self.s1 = User.objects.create_user(
            email="s1@hist.edu", username="s1_hist", password="Password123!",
            first_name="Ada", last_name="One", role="student", school=self.school_a,
        )
        self.s2 = User.objects.create_user(
            email="s2@hist.edu", username="s2_hist", password="Password123!",
            first_name="Bola", last_name="Two", role="student", school=self.school_a,
        )
        self.s6 = User.objects.create_user(
            email="s6@hist.edu", username="s6_hist", password="Password123!",
            first_name="Grad", last_name="Six", role="student", school=self.school_a,
        )
        self.sp1 = StudentProfile.objects.create(user=self.s1, admission_number="HIST-1", current_class=self.cls_p1, parent=self.parent_a)
        self.sp2 = StudentProfile.objects.create(user=self.s2, admission_number="HIST-2", current_class=self.cls_p1)
        self.sp6 = StudentProfile.objects.create(user=self.s6, admission_number="HIST-6", current_class=self.cls_p6)

        subj_p1 = Subject.objects.create(school=self.school_a, name="Maths", code="MTH-H1", level=self.lvl_1)
        subj_p6 = Subject.objects.create(school=self.school_a, name="Maths", code="MTH-H6", level=self.lvl_6)
        at = AssessmentType.objects.create(school=self.school_a, name="Final", max_score=100, weight=Decimal("100.00"))
        self.ass_p1 = Assessment.objects.create(name="P1 Final", assessment_type=at, school_class=self.cls_p1, subject=subj_p1, term=self.term_2025)
        self.ass_p6 = Assessment.objects.create(name="P6 Final", assessment_type=at, school_class=self.cls_p6, subject=subj_p6, term=self.term_2025)

        self.sc1 = StudentScore.objects.create(student=self.s1, assessment=self.ass_p1, score_obtained=Decimal("90.00"))
        self.sc2 = StudentScore.objects.create(student=self.s2, assessment=self.ass_p1, score_obtained=Decimal("70.00"))
        self.sc6 = StudentScore.objects.create(student=self.s6, assessment=self.ass_p6, score_obtained=Decimal("85.00"))

        self.rc1 = ReportCard.objects.create(student=self.s1, term=self.term_2025, is_published=True)
        self.rc2 = ReportCard.objects.create(student=self.s2, term=self.term_2025, is_published=True)
        self.rc6 = ReportCard.objects.create(student=self.s6, term=self.term_2025, is_published=True)

    def test_rollover_preserves_historical_report_cards_rankings_and_reopen_edits(self):
        from academics.models import StudentClassHistory

        self.client.force_authenticate(user=self.admin_a)
        res = self.client.post(f'/api/academics/years/{self.year_2026.id}/rollover/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        # Pupils moved: s1 & s2 promoted to Primary 2A (2026/2027), s6 graduated (current_class=None)
        self.sp1.refresh_from_db()
        self.sp6.refresh_from_db()
        self.assertEqual(self.sp1.current_class.academic_year_id, self.year_2026.id)
        self.assertIsNone(self.sp6.current_class)
        self.assertEqual(self.sp6.status, 'graduated')

        # StudentClassHistory captured both prior (promoted/graduated) and new (enrolled) records
        self.assertTrue(StudentClassHistory.objects.filter(student=self.s1, academic_year=self.year_2025, school_class=self.cls_p1, status='promoted').exists())
        self.assertTrue(StudentClassHistory.objects.filter(student=self.s1, academic_year=self.year_2026, status='enrolled').exists())
        self.assertTrue(StudentClassHistory.objects.filter(student=self.s6, academic_year=self.year_2025, school_class=self.cls_p6, status='graduated').exists())

        # Historical report cards STILL show original class_name, class_size, class_position, and calculated_results
        rc1_data = self.client.get(reverse('reportcard-detail', kwargs={'pk': self.rc1.id})).data
        self.assertEqual(rc1_data['class_name'], 'Primary 1A')
        self.assertEqual(rc1_data['class_size'], 2)
        self.assertEqual(rc1_data['class_position'], 1)
        self.assertEqual(rc1_data['calculated_results']['total_score'], '90.00')

        rc2_data = self.client.get(reverse('reportcard-detail', kwargs={'pk': self.rc2.id})).data
        self.assertEqual(rc2_data['class_size'], 2)
        self.assertEqual(rc2_data['class_position'], 2)

        # Graduated pupil (current_class=None) STILL preserves historical report card
        rc6_data = self.client.get(reverse('reportcard-detail', kwargs={'pk': self.rc6.id})).data
        self.assertEqual(rc6_data['class_name'], 'Primary 6A')
        self.assertEqual(rc6_data['class_size'], 1)
        self.assertEqual(rc6_data['class_position'], 1)
        self.assertEqual(rc6_data['calculated_results']['total_score'], '85.00')

        # Reopening prior-term report card after rollover allows audited score correction & republication
        self.assertEqual(
            self.client.post(reverse('reportcard-reopen', kwargs={'pk': self.rc2.id}), {'reason': 'Audit correction'}, format='json').status_code,
            status.HTTP_200_OK,
        )
        res_edit = self.client.patch(
            reverse('studentscore-detail', kwargs={'pk': self.sc2.id}),
            {'score_obtained': '95.00'},
            format='json',
        )
        self.assertEqual(res_edit.status_code, status.HTTP_200_OK)
        res_repub = self.client.patch(
            reverse('reportcard-detail', kwargs={'pk': self.rc2.id}),
            {'is_published': True},
            format='json',
        )
        self.assertEqual(res_repub.status_code, status.HTTP_200_OK)
        self.assertEqual(res_repub.data['class_position'], 1)

    def test_class_history_endpoint_enforces_tenant_and_role_isolation(self):
        from academics.services import record_student_class_history
        record_student_class_history(self.s1, self.cls_p1, status='enrolled')
        record_student_class_history(self.s2, self.cls_p1, status='enrolled')
        record_student_class_history(self.s6, self.cls_p6, status='enrolled')

        url = reverse('class-history-list')

        # Admin A sees all 3 in School A; Admin B sees 0
        self.client.force_authenticate(user=self.admin_a)
        res_a = self.client.get(url).data
        self.assertEqual(len(res_a.get('results', res_a)), 3)

        # Read-only endpoint rejects writes
        self.assertEqual(self.client.post(url, {}, format='json').status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

        self.client.force_authenticate(user=self.admin_b)
        res_b = self.client.get(url).data
        self.assertEqual(len(res_b.get('results', res_b)), 0)

        # Parent sees only own child (s1)
        self.client.force_authenticate(user=self.parent_a)
        res_p = self.client.get(url).data
        items_p = res_p.get('results', res_p)
        self.assertEqual(len(items_p), 1)
        self.assertEqual(str(items_p[0]['student']), str(self.s1.id))

        # Student sees only own history
        self.client.force_authenticate(user=self.s2)
        res_s = self.client.get(url).data
        items_s = res_s.get('results', res_s)
        self.assertEqual(len(items_s), 1)
        self.assertEqual(str(items_s[0]['student']), str(self.s2.id))

    def test_backfill_migration_populates_student_class_history(self):
        from importlib import import_module
        from django.apps import apps as django_apps
        from academics.models import StudentClassHistory

        StudentClassHistory.objects.all().delete()
        mig = import_module('academics.migrations.0015_studentclasshistory')
        mig.backfill_student_class_history(django_apps, None)
        self.assertEqual(StudentClassHistory.objects.filter(school=self.school_a).count(), 3)


class LessonMaterialGuardTests(APITestCase):
    """M2-ACD-006: LessonMaterial class-ownership, approved-delete lock, RBAC & tenant isolation."""

    def setUp(self):
        from datetime import date
        from academics.models import ClassLevel, SchoolClass, Subject, LessonMaterial
        from tenants.models import School, SchoolBranding, SchoolRole, seed_default_roles_for_school

        self.school_a = School.objects.create(name="Alpha Materials", slug="alpha-mat", status="active")
        self.school_b = School.objects.create(name="Beta Materials", slug="beta-mat", status="active")
        SchoolBranding.objects.create(school=self.school_a)
        SchoolBranding.objects.create(school=self.school_b)
        seed_default_roles_for_school(self.school_a)
        seed_default_roles_for_school(self.school_b)

        teacher_role = SchoolRole.objects.get(school=self.school_a, slug="class-teacher")

        self.admin_a = User.objects.create_user(
            email="admin_a@mat.edu", username="admin_a_mat", password="Password123!",
            first_name="Admin", last_name="A", role="admin", is_staff=True, school=self.school_a,
        )
        self.admin_b = User.objects.create_user(
            email="admin_b@mat.edu", username="admin_b_mat", password="Password123!",
            first_name="Admin", last_name="B", role="admin", is_staff=True, school=self.school_b,
        )
        self.teacher_a1 = User.objects.create_user(
            email="t1@mat.edu", username="t1_mat", password="Password123!",
            first_name="Teach", last_name="One", role="teacher",
            school=self.school_a, school_role=teacher_role,
        )
        self.teacher_a2 = User.objects.create_user(
            email="t2@mat.edu", username="t2_mat", password="Password123!",
            first_name="Teach", last_name="Two", role="teacher",
            school=self.school_a, school_role=teacher_role,
        )

        self.year_a = AcademicYear.objects.create(school=self.school_a, name="2026/2027", start_date=date(2026, 9, 1), end_date=date(2027, 7, 31), is_current=True)
        self.term_a = Term.objects.create(academic_year=self.year_a, name="1st Term", start_date=date(2026, 9, 1), end_date=date(2026, 12, 15), is_current=True)
        self.year_b = AcademicYear.objects.create(school=self.school_b, name="2026/2027", start_date=date(2026, 9, 1), end_date=date(2027, 7, 31), is_current=True)

        lvl_a = ClassLevel.objects.create(school=self.school_a, name="Primary 1", numeric_level=1)
        lvl_b = ClassLevel.objects.create(school=self.school_b, name="Primary 1", numeric_level=1)
        self.cls_a1 = SchoolClass.objects.create(school=self.school_a, name="Primary 1A", level=lvl_a, teacher=self.teacher_a1, academic_year=self.year_a)
        self.cls_a2 = SchoolClass.objects.create(school=self.school_a, name="Primary 1B", level=lvl_a, teacher=self.teacher_a2, academic_year=self.year_a)
        self.cls_b1 = SchoolClass.objects.create(school=self.school_b, name="Primary 1X", level=lvl_b, academic_year=self.year_b)

        self.subj_a = Subject.objects.create(school=self.school_a, name="Science", code="SCI-M1", level=lvl_a)
        self.subj_b = Subject.objects.create(school=self.school_b, name="Science", code="SCI-M2", level=lvl_b)

        self.approved_mat = LessonMaterial.objects.create(
            teacher=self.teacher_a1, school_class=self.cls_a1, subject=self.subj_a, term=self.term_a,
            week="Week 1", topic="Photosynthesis", objectives="Learn photosynthesis", status="approved",
        )
        self.draft_mat = LessonMaterial.objects.create(
            teacher=self.teacher_a1, school_class=self.cls_a1, subject=self.subj_a, term=self.term_a,
            week="Week 2", topic="Respiration", objectives="Learn respiration", status="draft",
        )

    def test_teacher_cannot_delete_approved_or_upload_to_other_class_or_school(self):
        from academics.models import LessonMaterial

        list_url = reverse('lessonmaterial-list')
        self.client.force_authenticate(user=self.teacher_a1)

        # Cannot upload to another teacher's class in same school
        res_other_cls = self.client.post(list_url, {
            'school_class': str(self.cls_a2.id), 'subject': str(self.subj_a.id),
            'week': 'Week 3', 'topic': 'Unauthorized', 'objectives': 'Test',
        }, format='json')
        self.assertEqual(res_other_cls.status_code, status.HTTP_403_FORBIDDEN)

        # Cannot upload to another school's class
        res_other_school = self.client.post(list_url, {
            'school_class': str(self.cls_b1.id), 'subject': str(self.subj_a.id),
            'week': 'Week 3', 'topic': 'Cross tenant', 'objectives': 'Test',
        }, format='json')
        self.assertEqual(res_other_school.status_code, status.HTTP_403_FORBIDDEN)

        # Can upload to own assigned class
        res_ok = self.client.post(list_url, {
            'school_class': str(self.cls_a1.id), 'subject': str(self.subj_a.id),
            'week': 'Week 3', 'topic': 'Own class', 'objectives': 'Test',
        }, format='json')
        self.assertEqual(res_ok.status_code, status.HTTP_201_CREATED)

        # Cannot delete approved material
        res_del_approved = self.client.delete(reverse('lessonmaterial-detail', kwargs={'pk': self.approved_mat.id}))
        self.assertEqual(res_del_approved.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(LessonMaterial.objects.filter(pk=self.approved_mat.pk).exists())

        # Can delete own draft material
        res_del_draft = self.client.delete(reverse('lessonmaterial-detail', kwargs={'pk': self.draft_mat.id}))
        self.assertEqual(res_del_draft.status_code, status.HTTP_204_NO_CONTENT)

        # Cross-tenant Admin B cannot see or delete School A's material
        self.client.force_authenticate(user=self.admin_b)
        self.assertEqual(
            self.client.delete(reverse('lessonmaterial-detail', kwargs={'pk': self.approved_mat.id})).status_code,
            status.HTTP_404_NOT_FOUND,
        )







