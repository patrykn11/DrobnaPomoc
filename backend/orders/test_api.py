import io
import tempfile
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.services import delete_account
from offers.models import Offer

from .models import Order, SavedRecipient, ServiceCategory

User = get_user_model()


class OrdersApiTestCase(APITestCase):
    def setUp(self):
        self.client_user = self.make_user("klient")
        self.other_user = self.make_user("inny_klient")
        self.contractor = self.make_user("wykonawca")
        self.category = ServiceCategory.objects.get(name="Hydraulika")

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
            "requested_date": timezone.localdate() + timedelta(days=3),
            "street": "Puławska",
            "building_number": "15",
            "apartment_number": "4",
            "postal_code": "02-515",
            "city": "Warszawa",
        }
        data.update(overrides)
        return Order.objects.create(**data)

    def order_payload(self, **overrides):
        data = {
            "category": self.category.id,
            "description": "Naprawa cieknącego syfonu",
            "requested_date": (timezone.localdate() + timedelta(days=2)).isoformat(),
            "street": "Marszałkowska",
            "building_number": "10",
            "apartment_number": "2",
            "postal_code": "00-001",
            "city": "Warszawa",
        }
        data.update(overrides)
        return data


class ServiceCategoryApiTests(OrdersApiTestCase):
    url = reverse("service-category-list")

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
        self.client.force_authenticate(self.client_user)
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


class CreateOrderApiTests(OrdersApiTestCase):
    url = reverse("order-list-create")

    def test_requires_authentication(self):
        response = self.client.post(self.url, self.order_payload(), format="json")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_creates_order_for_self(self):
        self.client.force_authenticate(self.client_user)
        response = self.client.post(self.url, self.order_payload(), format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["created_by"], self.client_user.id)
        self.assertEqual(response.data["status"], Order.Status.AWAITING_OFFERS)
        self.assertEqual(response.data["channel"], Order.Channel.WEB)
        self.assertEqual(response.data["category_name"], "Hydraulika")
        self.assertEqual(response.data["postal_code"], "00-001")
        self.assertEqual(Order.objects.count(), 1)

    def test_ignores_phone_channel_and_always_sets_web(self):
        self.client.force_authenticate(self.client_user)
        response = self.client.post(
            self.url,
            self.order_payload(channel=Order.Channel.PHONE),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["channel"], Order.Channel.WEB)
        self.assertEqual(Order.objects.get().channel, Order.Channel.WEB)

    def test_creates_order_for_recipient_with_phone_and_consent(self):
        self.client.force_authenticate(self.client_user)
        payload = self.order_payload(
            recipient_name="Anna Nowak",
            recipient_phone="+48500600700",
            recipient_consent=True,
        )
        response = self.client.post(self.url, payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["recipient_name"], "Anna Nowak")
        self.assertEqual(response.data["recipient_phone"], "+48500600700")
        self.assertTrue(response.data["recipient_consent"])

    def test_creates_order_with_optional_photo(self):
        with tempfile.TemporaryDirectory() as media_dir:
            with override_settings(MEDIA_ROOT=media_dir):
                image_buffer = io.BytesIO()
                Image.new("RGB", (10, 10), color="red").save(image_buffer, format="PNG")
                photo = SimpleUploadedFile(
                    "kran.png", image_buffer.getvalue(), content_type="image/png"
                )

                self.client.force_authenticate(self.client_user)
                payload = self.order_payload(photo=photo)
                response = self.client.post(self.url, payload, format="multipart")

                self.assertEqual(response.status_code, status.HTTP_201_CREATED)
                self.assertIsNotNone(response.data["photo"])
                self.assertIn("kran", response.data["photo"])

    def test_rejects_invalid_postal_code(self):
        self.client.force_authenticate(self.client_user)
        for bad_code in ("12345", "00-00a", "0-0001"):
            response = self.client.post(
                self.url, self.order_payload(postal_code=bad_code), format="json"
            )
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn("postal_code", response.data)
        self.assertFalse(Order.objects.exists())

    def test_rejects_past_requested_date(self):
        self.client.force_authenticate(self.client_user)
        yesterday = (timezone.localdate() - timedelta(days=1)).isoformat()
        response = self.client.post(
            self.url, self.order_payload(requested_date=yesterday), format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("requested_date", response.data)

    def test_creates_flexible_order_without_date_and_with_time_of_day(self):
        self.client.force_authenticate(self.client_user)
        payload = self.order_payload(
            requested_date=None,
            is_flexible_date=True,
            preferred_time_of_day=Order.TimeOfDay.MORNING,
        )
        response = self.client.post(self.url, payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(response.data["requested_date"])
        self.assertTrue(response.data["is_flexible_date"])
        self.assertEqual(
            response.data["preferred_time_of_day"], Order.TimeOfDay.MORNING
        )

    def test_rejects_missing_date_when_not_flexible(self):
        self.client.force_authenticate(self.client_user)
        payload = self.order_payload(requested_date=None, is_flexible_date=False)
        response = self.client.post(self.url, payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("requested_date", response.data)
        self.assertFalse(Order.objects.exists())

    def test_rejects_invalid_time_of_day(self):
        self.client.force_authenticate(self.client_user)
        response = self.client.post(
            self.url,
            self.order_payload(preferred_time_of_day="MIDNIGHT"),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("preferred_time_of_day", response.data)

    def test_rejects_inactive_category(self):
        inactive = ServiceCategory.objects.create(name="Stara usługa", is_active=False)
        self.client.force_authenticate(self.client_user)
        response = self.client.post(
            self.url, self.order_payload(category=inactive.id), format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("category", response.data)

    def test_recipient_name_requires_phone_and_consent(self):
        self.client.force_authenticate(self.client_user)

        # Brak telefonu i zgody
        response = self.client.post(
            self.url,
            self.order_payload(recipient_name="Anna Nowak"),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("recipient_phone", response.data)
        self.assertIn("recipient_consent", response.data)

        # Jest telefon, brak zgody
        response = self.client.post(
            self.url,
            self.order_payload(
                recipient_name="Anna Nowak",
                recipient_phone="+48500600700",
                recipient_consent=False,
            ),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("recipient_consent", response.data)

        # Jest zgoda, brak telefonu
        response = self.client.post(
            self.url,
            self.order_payload(
                recipient_name="Anna Nowak",
                recipient_consent=True,
            ),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("recipient_phone", response.data)

    def test_recipient_phone_without_name_and_consent_is_rejected(self):
        self.client.force_authenticate(self.client_user)
        response = self.client.post(
            self.url,
            self.order_payload(recipient_phone="+48500600700"),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("recipient_name", response.data)
        self.assertIn("recipient_consent", response.data)


class ListOrdersApiTests(OrdersApiTestCase):
    url = reverse("order-list-create")

    def test_requires_authentication(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_returns_only_own_orders_with_active_offers_count(self):
        own_order = self.make_order()
        self.make_order(created_by=self.other_user)
        self.make_order(created_by=self.other_user, contractor=self.client_user)

        Offer.objects.create(
            order=own_order,
            contractor=self.contractor,
            price=Decimal("150.00"),
            proposed_date=timezone.localdate() + timedelta(days=3),
            status=Offer.Status.SUBMITTED,
        )
        Offer.objects.create(
            order=own_order,
            contractor=self.other_user,
            price=Decimal("140.00"),
            proposed_date=timezone.localdate() + timedelta(days=3),
            status=Offer.Status.WITHDRAWN,
        )

        self.client.force_authenticate(self.client_user)
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in response.data], [own_order.id])
        self.assertEqual(response.data[0]["offers_count"], 1)
        self.assertEqual(response.data[0]["category_name"], "Hydraulika")


class OrderDetailApiTests(OrdersApiTestCase):
    def setUp(self):
        super().setUp()
        self.order = self.make_order(
            recipient_name="Babcia Zofia",
            recipient_phone="+48600700800",
            recipient_consent=True,
        )
        self.url = reverse("order-detail", args=[self.order.id])

    def test_requires_authentication(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_author_sees_full_order_and_address(self):
        self.client.force_authenticate(self.client_user)
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["street"], "Puławska")
        self.assertEqual(response.data["building_number"], "15")
        self.assertEqual(response.data["apartment_number"], "4")
        self.assertEqual(response.data["postal_code"], "02-515")
        self.assertEqual(response.data["recipient_name"], "Babcia Zofia")
        self.assertIsNone(response.data["contractor_name"])

    def test_assigned_contractor_sees_full_order_and_address(self):
        self.order.contractor = self.contractor
        self.order.status = Order.Status.ASSIGNED
        self.order.save(update_fields=["contractor", "status"])

        self.client.force_authenticate(self.contractor)
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["street"], "Puławska")
        self.assertEqual(response.data["postal_code"], "02-515")
        self.assertEqual(response.data["contractor_name"], "Wykonawca Testowy")

    def test_stranger_and_unassigned_contractor_get_404_without_address(self):
        for user in (self.other_user, self.contractor):
            self.client.force_authenticate(user)
            response = self.client.get(self.url)
            self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
            body = str(response.content, "utf-8")
            for secret in ("Puławska", "02-515", "Babcia Zofia", "+48600700800"):
                self.assertNotIn(secret, body)


class CancelOrderApiTests(OrdersApiTestCase):
    def url(self, order):
        return reverse("order-cancel", args=[order.id])

    def test_requires_authentication(self):
        order = self.make_order()
        response = self.client.post(self.url(order))
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_author_cancels_awaiting_offers_and_rejects_submitted_offers(self):
        order = self.make_order(status=Order.Status.AWAITING_OFFERS)
        submitted_offer = Offer.objects.create(
            order=order,
            contractor=self.contractor,
            price=Decimal("150.00"),
            proposed_date=timezone.localdate() + timedelta(days=3),
            status=Offer.Status.SUBMITTED,
        )
        withdrawn_offer = Offer.objects.create(
            order=order,
            contractor=self.other_user,
            price=Decimal("130.00"),
            proposed_date=timezone.localdate() + timedelta(days=3),
            status=Offer.Status.WITHDRAWN,
        )

        self.client.force_authenticate(self.client_user)
        response = self.client.post(self.url(order))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], Order.Status.CANCELLED)
        order.refresh_from_db()
        submitted_offer.refresh_from_db()
        withdrawn_offer.refresh_from_db()
        self.assertEqual(order.status, Order.Status.CANCELLED)
        self.assertEqual(submitted_offer.status, Offer.Status.REJECTED)
        self.assertEqual(withdrawn_offer.status, Offer.Status.WITHDRAWN)

    def test_author_cancels_awaiting_contractor_order(self):
        order = self.make_order(status=Order.Status.AWAITING_CONTRACTOR)
        self.client.force_authenticate(self.client_user)
        response = self.client.post(self.url(order))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.CANCELLED)

    def test_cannot_cancel_order_in_disallowed_statuses(self):
        disallowed_statuses = [
            Order.Status.ASSIGNED,
            Order.Status.IN_PROGRESS,
            Order.Status.AWAITING_ACCEPTANCE,
            Order.Status.UNDER_CLARIFICATION,
            Order.Status.COMPLAINT,
            Order.Status.COMPLETED,
            Order.Status.CANCELLED,
        ]
        self.client.force_authenticate(self.client_user)
        for current_status in disallowed_statuses:
            order = self.make_order(status=current_status)
            response = self.client.post(self.url(order))
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            order.refresh_from_db()
            self.assertEqual(order.status, current_status)

    def test_non_author_cannot_cancel_order(self):
        order = self.make_order(status=Order.Status.AWAITING_OFFERS)
        for user in (self.other_user, self.contractor):
            self.client.force_authenticate(user)
            response = self.client.post(self.url(order))
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
            order.refresh_from_db()
            self.assertEqual(order.status, Order.Status.AWAITING_OFFERS)

    def test_unknown_order_returns_404(self):
        self.client.force_authenticate(self.client_user)
        response = self.client.post(reverse("order-cancel", args=[999999]))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


class SavedRecipientApiTests(OrdersApiTestCase):
    """WU-16: zleceniodawca zdalny zapisuje odbiorców do kolejnych zleceń."""

    def payload(self, **overrides):
        data = {
            "name": "Maria Nowak",
            "phone": "600100200",
            "street": "Puławska",
            "building_number": "15",
            "apartment_number": "4",
            "postal_code": "02-515",
            "city": "Warszawa",
        }
        data.update(overrides)
        return data

    def test_saves_and_lists_own_recipients_without_duplicates(self):
        SavedRecipient.objects.create(owner=self.other_user, **self.payload())
        self.client.force_authenticate(self.client_user)
        url = reverse("saved-recipient-list")

        created = self.client.post(url, self.payload(), format="json")
        # Ten sam odbiorca drugi raz - nowy adres (bez lokalu) zamiast duplikatu
        new_address = self.payload(street="Marszałkowska")
        del new_address["apartment_number"]
        updated = self.client.post(url, new_address, format="json")

        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        listed = self.client.get(url).data
        self.assertEqual(len(listed), 1)
        self.assertEqual(listed[0]["street"], "Marszałkowska")
        self.assertEqual(listed[0]["apartment_number"], "")

    def test_cannot_delete_foreign_recipient_and_account_deletion_removes_them(self):
        foreign = SavedRecipient.objects.create(owner=self.other_user, **self.payload())
        SavedRecipient.objects.create(owner=self.client_user, **self.payload())
        self.client.force_authenticate(self.client_user)

        response = self.client.delete(
            reverse("saved-recipient-detail", args=[foreign.id])
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        delete_account(user=self.client_user)
        self.assertFalse(SavedRecipient.objects.filter(owner=self.client_user).exists())
        self.assertTrue(SavedRecipient.objects.filter(pk=foreign.pk).exists())
