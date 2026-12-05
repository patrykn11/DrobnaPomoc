from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import ContractorProfile, Role
from orders.models import ServiceCategory

from .models import ContractorApplication, VerificationAnswer, VerificationQuestion
from .permissions import IsApprovedContractor


class ContractorVerificationApiTests(APITestCase):
    def setUp(self):
        user_model = get_user_model()
        self.admin = user_model.objects.create_superuser(
            username="admin",
            email="admin@example.com",
            password="haslo123",
        )
        self.consultant = user_model.objects.create_user(
            username="consultant",
            first_name="Jan",
            last_name="Konsultant",
            email="consultant@example.com",
            password="haslo123",
        )
        consultant_role, _ = Role.objects.get_or_create(code=Role.Code.CONSULTANT)
        self.consultant.roles.add(consultant_role)
        self.contractor = user_model.objects.create_user(
            username="contractor",
            email="contractor@example.com",
            password="haslo123",
        )
        self.category = ServiceCategory.objects.get(name="Hydraulika")
        self.question = VerificationQuestion.objects.create(
            text="Jakie masz doświadczenie?", created_by=self.admin
        )

    def make_application(self, **kwargs):
        data = {"city": "Warszawa", "service_radius_km": 25, "description": "Naprawy"}
        data.update(kwargs)
        application = ContractorApplication.objects.create(**data)
        application.service_categories.set([self.category])
        return application

    def test_consultant_cannot_create_question(self):
        self.client.force_authenticate(user=self.consultant)

        response = self.client.post(
            reverse("verification-questions"),
            {"text": "Czy posiadasz uprawnienia?", "is_required": True, "order": 2},
        )

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_contractor_cannot_create_question(self):
        self.client.force_authenticate(user=self.contractor)

        response = self.client.post(
            reverse("verification-questions"), {"text": "Niedozwolone pytanie"}
        )

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_inactive_question_is_not_returned(self):
        self.question.is_active = False
        self.question.save(update_fields=["is_active"])
        self.client.force_authenticate(user=self.contractor)

        response = self.client.get(reverse("verification-questions"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

    def test_contractor_can_submit_answers(self):
        self.client.force_authenticate(user=self.contractor)

        response = self.client.post(
            reverse("my-applications"),
            {
                "city": "Warszawa",
                "service_radius_km": 25,
                "description": "Drobne naprawy",
                "service_categories": [self.category.pk],
                "answers": [
                    {
                        "question": self.question.pk,
                        "answer": "Mam pięć lat doświadczenia.",
                    }
                ],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        application = ContractorApplication.objects.get(contractor=self.contractor)
        answer = VerificationAnswer.objects.get(application=application)
        self.assertEqual(answer.question_text, self.question.text)
        self.assertEqual(application.status, ContractorApplication.Status.PENDING)
        self.assertEqual(list(application.service_categories.all()), [self.category])
        self.assertEqual(application.city, "Warszawa")
        self.assertEqual(application.service_radius_km, 25)
        self.assertEqual(application.description, "Drobne naprawy")

    def test_all_required_questions_must_be_answered(self):
        self.client.force_authenticate(user=self.contractor)

        response = self.client.post(
            reverse("my-applications"),
            {
                "city": "Warszawa",
                "service_radius_km": 25,
                "description": "Naprawy",
                "service_categories": [self.category.pk],
                "answers": [],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("answers", response.data)

    def test_consultant_can_approve_application(self):
        application = self.make_application(
            contractor=self.contractor,
            city="Warszawa",
            service_radius_km=25,
            description="Drobne naprawy",
        )
        self.client.force_authenticate(user=self.consultant)

        response = self.client.patch(
            reverse("review-application", args=[application.pk]),
            {"status": "APPROVED", "review_note": "Weryfikacja poprawna."},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        application.refresh_from_db()
        self.assertEqual(application.status, ContractorApplication.Status.APPROVED)
        self.assertEqual(application.reviewed_by, self.consultant)
        self.assertIsNotNone(application.reviewed_at)
        self.assertTrue(ContractorProfile.objects.filter(user=self.contractor).exists())
        profile = ContractorProfile.objects.get(user=self.contractor)
        self.assertEqual(list(profile.service_categories.all()), [self.category])
        self.assertEqual(profile.city, "Warszawa")
        self.assertEqual(profile.service_radius_km, 25)
        self.assertEqual(profile.description, "Drobne naprawy")
        self.assertTrue(self.contractor.has_role(Role.Code.CLIENT))
        self.assertTrue(self.contractor.has_role(Role.Code.CONTRACTOR))

        self.client.force_authenticate(user=self.contractor)
        profile_response = self.client.get(reverse("me"))
        self.assertTrue(profile_response.data["is_contractor"])
        self.assertEqual(
            profile_response.data["roles"],
            [Role.Code.CLIENT, Role.Code.CONTRACTOR],
        )

    def test_contractor_cannot_review_application(self):
        application = self.make_application(contractor=self.contractor)
        self.client.force_authenticate(user=self.contractor)

        response = self.client.patch(
            reverse("review-application", args=[application.pk]), {"status": "APPROVED"}
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_rejected_application_does_not_grant_contractor_role(self):
        application = self.make_application(contractor=self.contractor)
        self.client.force_authenticate(user=self.consultant)

        response = self.client.patch(
            reverse("review-application", args=[application.pk]),
            {"status": "REJECTED"},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(self.contractor.has_role(Role.Code.CONTRACTOR))

    def test_consultant_sees_newest_applications_first(self):
        older_application = self.make_application(
            contractor=self.contractor, status=ContractorApplication.Status.REJECTED
        )
        newer_application = self.make_application(contractor=self.contractor)
        self.client.force_authenticate(user=self.consultant)

        response = self.client.get(reverse("verification-applications"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        returned_ids = [application["id"] for application in response.data["results"]]
        self.assertEqual(returned_ids[:2], [newer_application.id, older_application.id])

    def test_consultant_applications_are_paginated(self):
        ContractorApplication.objects.bulk_create(
            [
                ContractorApplication(
                    contractor=self.contractor,
                    city="Warszawa",
                    service_radius_km=25,
                    description="Naprawy",
                    status=ContractorApplication.Status.REJECTED,
                )
                for _ in range(21)
            ]
        )
        self.client.force_authenticate(user=self.consultant)

        response = self.client.get(reverse("verification-applications"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 21)
        self.assertEqual(len(response.data["results"]), 20)
        self.assertIsNotNone(response.data["next"])

    def test_application_cannot_be_reviewed_twice(self):
        application = self.make_application(contractor=self.contractor)
        self.client.force_authenticate(user=self.consultant)
        review_url = reverse("review-application", args=[application.pk])

        first_response = self.client.patch(review_url, {"status": "APPROVED"})
        second_response = self.client.patch(review_url, {"status": "REJECTED"})

        self.assertEqual(first_response.status_code, status.HTTP_200_OK)
        self.assertEqual(second_response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_approved_application_grants_contractor_permission(self):
        contractor_role, _ = Role.objects.get_or_create(code=Role.Code.CONTRACTOR)
        self.contractor.roles.add(contractor_role)
        request = type("Request", (), {"user": self.contractor})()

        self.assertTrue(IsApprovedContractor().has_permission(request, None))

        self.contractor.roles.remove(contractor_role)
        self.assertFalse(IsApprovedContractor().has_permission(request, None))

    def test_profile_fields_are_required_and_radius_must_be_positive(self):
        self.client.force_authenticate(user=self.contractor)
        answers = [{"question": self.question.pk, "answer": "Doświadczenie"}]
        response = self.client.post(
            reverse("my-applications"), {"answers": answers}, format="json"
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("city", response.data)
        self.assertIn("description", response.data)
        self.assertIn("service_radius_km", response.data)
        response = self.client.post(
            reverse("my-applications"),
            {
                "service_categories": [self.category.pk],
                "answers": answers,
                "city": "Warszawa",
                "description": "Naprawy",
                "service_radius_km": 0,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("service_radius_km", response.data)
        self.assertFalse(
            ContractorApplication.objects.filter(contractor=self.contractor).exists()
        )

    def test_consultant_can_revoke_approval_and_user_can_reapply(self):
        application = self.make_application(contractor=self.contractor)
        self.client.force_authenticate(user=self.consultant)
        self.client.patch(
            reverse("review-application", args=[application.pk]),
            {"status": "APPROVED", "review_note": "OK"},
        )
        response = self.client.patch(
            reverse("revoke-application", args=[application.pk]),
            {"revocation_note": "Wymaga ponownej weryfikacji"},
        )
        self.assertEqual(response.status_code, 200)
        application.refresh_from_db()
        self.assertEqual(application.status, ContractorApplication.Status.REVOKED)
        self.assertEqual(application.review_note, "OK")
        self.assertEqual(application.revoked_by, self.consultant)
        self.assertEqual(response.data["revoked_by"], self.consultant.get_full_name())
        self.assertEqual(response.data["reviewed_by"], self.consultant.get_full_name())
        self.assertIsNotNone(application.revoked_at)
        self.assertFalse(self.contractor.has_role(Role.Code.CONTRACTOR))
        self.assertTrue(self.contractor.has_role(Role.Code.CLIENT))
        self.assertTrue(ContractorProfile.objects.filter(user=self.contractor).exists())
        self.client.force_authenticate(user=self.contractor)
        response = self.client.post(
            reverse("my-applications"),
            {
                "city": "Warszawa",
                "service_radius_km": 10,
                "description": "Naprawy",
                "service_categories": [self.category.pk],
                "answers": [{"question": self.question.pk, "answer": "Doświadczenie"}],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)

    def test_revocation_requires_consultant_approved_status_and_reason(self):
        application = self.make_application(contractor=self.contractor)
        url = reverse("revoke-application", args=[application.pk])
        self.client.force_authenticate(user=self.contractor)
        self.assertEqual(
            self.client.patch(url, {"revocation_note": "Powód"}).status_code, 403
        )
        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.patch(url, {"revocation_note": "Powód"}).status_code, 401
        )
        self.client.force_authenticate(user=self.consultant)
        self.assertEqual(
            self.client.patch(url, {"revocation_note": "Powód"}).status_code, 400
        )
        self.client.patch(
            reverse("review-application", args=[application.pk]), {"status": "APPROVED"}
        )
        self.assertEqual(
            self.client.patch(url, {"revocation_note": " "}).status_code, 400
        )
        self.assertTrue(self.contractor.has_role(Role.Code.CONTRACTOR))
        self.assertEqual(
            self.client.patch(url, {"revocation_note": "Powód"}).status_code, 200
        )
        self.assertEqual(
            self.client.patch(url, {"revocation_note": "Powtórka"}).status_code, 400
        )

    def test_revoked_application_can_be_approved_again(self):
        application = self.make_application(
            contractor=self.contractor,
            status=ContractorApplication.Status.REVOKED,
            city="Warszawa",
            description="Naprawy",
            service_radius_km=20,
            revocation_note="Ponowna ocena",
            revoked_at=timezone.now(),
            revoked_by=self.consultant,
        )
        self.client.force_authenticate(user=self.contractor)
        url = reverse("review-application", args=[application.pk])
        self.assertEqual(
            self.client.patch(url, {"status": "APPROVED"}).status_code, 403
        )
        self.client.force_authenticate(user=self.consultant)
        self.assertEqual(
            self.client.patch(url, {"status": "REJECTED"}).status_code, 400
        )
        self.assertEqual(
            self.client.patch(url, {"status": "APPROVED"}).status_code, 200
        )
        application.refresh_from_db()
        self.assertEqual(application.status, ContractorApplication.Status.APPROVED)
        self.assertEqual(application.revocation_note, "")
        self.assertIsNone(application.revoked_at)
        self.assertIsNone(application.revoked_by)
        self.assertTrue(self.contractor.has_role(Role.Code.CONTRACTOR))
        self.assertEqual(
            ContractorProfile.objects.get(user=self.contractor).city, "Warszawa"
        )

    def test_cannot_restore_old_application_when_another_is_active(self):
        application = self.make_application(
            contractor=self.contractor,
            status=ContractorApplication.Status.REVOKED,
        )
        self.make_application(contractor=self.contractor)
        self.client.force_authenticate(user=self.consultant)
        response = self.client.patch(
            reverse("review-application", args=[application.pk]), {"status": "APPROVED"}
        )
        self.assertEqual(response.status_code, 400)
        self.assertFalse(self.contractor.has_role(Role.Code.CONTRACTOR))

    def test_consultant_cannot_approve_own_application(self):
        self.client.force_authenticate(user=self.consultant)
        for application_status in [
            ContractorApplication.Status.PENDING,
            ContractorApplication.Status.REVOKED,
        ]:
            with self.subTest(status=application_status):
                application = self.make_application(
                    contractor=self.consultant, status=application_status
                )
                response = self.client.patch(
                    reverse("review-application", args=[application.pk]),
                    {"status": "APPROVED"},
                )
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
                application.refresh_from_db()
                self.assertEqual(application.status, application_status)
                self.assertIsNone(application.reviewed_at)
                self.assertFalse(self.consultant.has_role(Role.Code.CONTRACTOR))
                self.assertFalse(
                    ContractorProfile.objects.filter(user=self.consultant).exists()
                )

    def test_consultant_can_filter_uppercase_status(self):
        self.make_application(contractor=self.contractor)
        self.client.force_authenticate(user=self.consultant)
        response = self.client.get(
            reverse("verification-applications"), {"status": "PENDING"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["status"], "PENDING")

    def test_submit_requires_nonempty_active_service_categories(self):
        self.client.force_authenticate(user=self.contractor)
        inactive = ServiceCategory.objects.create(name="Nieaktywna", is_active=False)
        data = {
            "city": "Warszawa",
            "service_radius_km": 25,
            "description": "Naprawy",
            "answers": [{"question": self.question.pk, "answer": "Doświadczenie"}],
        }
        for categories in [None, [], [inactive.pk], [99999999]]:
            with self.subTest(categories=categories):
                payload = dict(data)
                if categories is not None:
                    payload["service_categories"] = categories
                response = self.client.post(
                    reverse("my-applications"), payload, format="json"
                )
                self.assertEqual(response.status_code, 400)
                self.assertIn("service_categories", response.data)
        self.assertFalse(
            ContractorApplication.objects.filter(contractor=self.contractor).exists()
        )
