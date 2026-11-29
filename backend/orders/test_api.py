from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import ServiceCategory

User = get_user_model()


class ServiceCategoryApiTests(APITestCase):
    url = reverse("service-category-list")

    def setUp(self):
        self.user = User.objects.create_user(
            username="klient",
            email="klient@example.com",
            password="haslo123",
            first_name="Jan",
            last_name="Kowalski",
        )

    def test_requires_authentication(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_returns_only_active_categories_with_price_ranges(self):
        ServiceCategory.objects.create(
            name="Nieaktywna usługa",
            min_price=Decimal("50.00"),
            max_price=Decimal("100.00"),
            is_active=False,
        )
        self.client.force_authenticate(self.user)
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        names = [item["name"] for item in response.data]
        self.assertEqual(len(names), 6)
        self.assertNotIn("Nieaktywna usługa", names)
        self.assertEqual(names, sorted(names))

        hydraulika = next(
            item for item in response.data if item["name"] == "Hydraulika"
        )
        self.assertEqual(hydraulika["min_price"], "100.00")
        self.assertEqual(hydraulika["max_price"], "400.00")
        self.assertEqual(
            set(hydraulika.keys()), {"id", "name", "min_price", "max_price"}
        )
