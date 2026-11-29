from datetime import date

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from orders.models import Order, ServiceCategory

User = get_user_model()

ADDRESS_FIELDS = (
    "street",
    "building_number",
    "apartment_number",
    "postal_code",
    "recipient_name",
    "recipient_phone",
    "photo",
)


class OffersApiTestCase(APITestCase):
    def setUp(self):
        self.client_user = self.make_user("klient")
        self.contractor = self.make_user("wykonawca")
        self.other_contractor = self.make_user("wykonawca2")
        self.stranger = self.make_user("obcy")
        self.category = ServiceCategory.objects.get(name="Hydraulika")
        self.order = self.make_order()

    def make_user(self, username):
        return User.objects.create_user(
            username=username,
            email=f"{username}@example.com",
            password="haslo123",
            first_name=username.capitalize(),
            last_name="Testowy",
        )

    def make_order(self, **overrides):
        data = {
            "created_by": self.client_user,
            "category": self.category,
            "description": "Cieknący kran w kuchni",
            "requested_date": date(2026, 12, 10),
            "street": "Puławska",
            "building_number": "15",
            "apartment_number": "4",
            "postal_code": "02-515",
            "city": "Warszawa",
        }
        data.update(overrides)
        return Order.objects.create(**data)


class OpenOrdersApiTests(OffersApiTestCase):
    url = reverse("open-orders")

    def test_requires_authentication(self):
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_lists_only_awaiting_offers_without_address(self):
        self.make_order(status=Order.Status.ASSIGNED)
        self.make_order(status=Order.Status.CANCELLED)
        self.client.force_authenticate(self.contractor)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in response.data], [self.order.id])
        item = response.data[0]
        self.assertEqual(item["city"], "Warszawa")
        self.assertEqual(item["category_name"], "Hydraulika")
        for field in ADDRESS_FIELDS:
            self.assertNotIn(field, item)
        self.assertNotIn("Puławska", str(response.content, "utf-8"))

    def test_excludes_own_orders(self):
        self.client.force_authenticate(self.client_user)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])
