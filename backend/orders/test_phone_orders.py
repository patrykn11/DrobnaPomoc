from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import Role

from .models import Order, ServiceCategory

User = get_user_model()


class PhoneOrderApiTests(APITestCase):
    def setUp(self):
        self.consultant = User.objects.create_user(
            username="consultant",
            email="consultant@example.com",
            password="test-pass-123",
        )
        consultant_role, _ = Role.objects.get_or_create(code=Role.Code.CONSULTANT)
        self.consultant.roles.add(consultant_role)

        self.other_user = User.objects.create_user(
            username="ordinary-user",
            email="ordinary@example.com",
            password="test-pass-123",
        )
        self.category = ServiceCategory.objects.get(name="Hydraulika")
        self.url = reverse("phone-order-list-create")
        self.payload = {
            "category": self.category.pk,
            "description": "Naprawa cieknącego kranu",
            "requested_date": (timezone.localdate() + timedelta(days=2)).isoformat(),
            "street": "Marszałkowska",
            "building_number": "10",
            "apartment_number": "2",
            "postal_code": "00-001",
            "city": "Warszawa",
            "recipient_name": "Jan Kowalski",
            "recipient_phone": "500600700",
            "recipient_consent": True,
            "quoted_price": "120.00",
        }

    def test_phone_endpoint_requires_authentication(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_non_consultant_cannot_create_or_list_phone_orders(self):
        self.client.force_authenticate(self.other_user)

        list_response = self.client.get(self.url)
        create_response = self.client.post(self.url, self.payload, format="json")

        self.assertEqual(list_response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(create_response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Order.objects.exists())

    def test_consultant_creates_phone_order(self):
        self.client.force_authenticate(self.consultant)
        payload = {
            **self.payload,
            # Klient nie może wybrać kanału, statusu ani autora.
            "channel": Order.Channel.WEB,
            "status": Order.Status.ASSIGNED,
            "created_by": self.other_user.pk,
        }

        response = self.client.post(self.url, payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        order = Order.objects.get()
        self.assertEqual(order.created_by, self.consultant)
        self.assertEqual(order.channel, Order.Channel.PHONE)
        self.assertEqual(order.status, Order.Status.AWAITING_CONTRACTOR)
        self.assertEqual(order.quoted_price, Decimal("120.00"))
        self.assertEqual(order.recipient_name, "Jan Kowalski")
        self.assertEqual(order.recipient_phone, "500600700")
        self.assertTrue(order.recipient_consent)
        self.assertIsNone(order.contractor)
        self.assertEqual(response.data["quoted_price"], "120.00")

    def test_phone_order_requires_name_phone_consent_and_positive_price(self):
        self.client.force_authenticate(self.consultant)
        invalid_payloads = [
            {"recipient_name": ""},
            {"recipient_phone": "not-a-phone"},
            {"recipient_consent": False},
            {"quoted_price": "0.00"},
            {"quoted_price": "-10.00"},
        ]

        for override in invalid_payloads:
            with self.subTest(override=override):
                response = self.client.post(
                    self.url,
                    {**self.payload, **override},
                    format="json",
                )
                self.assertEqual(
                    response.status_code,
                    status.HTTP_400_BAD_REQUEST,
                    response.data,
                )

        self.assertFalse(Order.objects.exists())

    def test_phone_order_rejects_past_date_and_inactive_category(self):
        self.client.force_authenticate(self.consultant)
        yesterday = (timezone.localdate() - timedelta(days=1)).isoformat()
        response = self.client.post(
            self.url,
            {**self.payload, "requested_date": yesterday},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("requested_date", response.data)

        inactive_category = ServiceCategory.objects.create(
            name="Nieaktywna kategoria",
            is_active=False,
        )
        response = self.client.post(
            self.url,
            {**self.payload, "category": inactive_category.pk},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("category", response.data)
        self.assertFalse(Order.objects.exists())

    def test_consultant_lists_phone_orders_from_all_consultants(self):
        self.client.force_authenticate(self.consultant)

        own_response = self.client.post(
            self.url,
            self.payload,
            format="json",
        )
        self.assertEqual(own_response.status_code, status.HTTP_201_CREATED)

        another_consultant = User.objects.create_user(
            username="another-consultant",
            email="another-consultant@example.com",
            password="test-pass-123",
        )
        consultant_role = Role.objects.get(code=Role.Code.CONSULTANT)
        another_consultant.roles.add(consultant_role)
        self.client.force_authenticate(another_consultant)

        other_response = self.client.post(
            self.url,
            self.payload,
            format="json",
        )
        self.assertEqual(other_response.status_code, status.HTTP_201_CREATED)

        self.client.force_authenticate(self.consultant)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            {item["id"] for item in response.data},
            {own_response.data["id"], other_response.data["id"]},
        )

    def test_phone_order_is_not_in_regular_web_order_list(self):
        self.client.force_authenticate(self.consultant)
        create_response = self.client.post(self.url, self.payload, format="json")
        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED)

        response = self.client.get(reverse("order-list-create"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

    def test_phone_order_detail_is_visible_to_its_consultant(self):
        self.client.force_authenticate(self.consultant)
        create_response = self.client.post(self.url, self.payload, format="json")
        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED)

        response = self.client.get(
            reverse("order-detail", args=[create_response.data["id"]])
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["channel"], Order.Channel.PHONE)
        self.assertEqual(response.data["quoted_price"], "120.00")

    def test_phone_order_cancellation_requires_consultant_role(self):
        self.client.force_authenticate(self.consultant)
        create_response = self.client.post(self.url, self.payload, format="json")
        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED)
        order_id = create_response.data["id"]

        self.consultant.roles.remove(Role.objects.get(code=Role.Code.CONSULTANT))
        response = self.client.post(reverse("order-cancel", args=[order_id]))
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        self.consultant.roles.add(Role.objects.get(code=Role.Code.CONSULTANT))
        response = self.client.post(reverse("order-cancel", args=[order_id]))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], Order.Status.CANCELLED)

    def test_phone_order_detail_is_visible_to_other_consultant(self):
        self.client.force_authenticate(self.consultant)

        create_response = self.client.post(
            self.url,
            self.payload,
            format="json",
        )
        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED)

        another_consultant = User.objects.create_user(
            username="another-consultant",
            email="another-consultant@example.com",
            password="test-pass-123",
        )
        consultant_role = Role.objects.get(code=Role.Code.CONSULTANT)
        another_consultant.roles.add(consultant_role)

        self.client.force_authenticate(another_consultant)

        response = self.client.get(
            reverse("order-detail", args=[create_response.data["id"]])
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["channel"], Order.Channel.PHONE)
