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
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]['id'], str(score.id))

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



