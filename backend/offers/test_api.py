import io
import tempfile
from datetime import date, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import Role
from orders.models import Order, ServiceCategory

from . import services
from .models import Offer, Visit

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
        self.contractor = self.make_user("wykonawca", contractor=True)
        self.other_contractor = self.make_user("wykonawca2", contractor=True)
        # Obcy to inny zweryfikowany wykonawca - nie powiązany ze zleceniem
        self.stranger = self.make_user("obcy", contractor=True)
        self.category = ServiceCategory.objects.get(name="Hydraulika")
        self.order = self.make_order()

    def make_user(self, username, contractor=False):
        user = User.objects.create_user(
            username=username,
            email=f"{username}@example.com",
            password="haslo123",
            first_name=username.capitalize(),
            last_name="Testowy",
        )
        if contractor:
            user.roles.add(Role.objects.get_or_create(code=Role.Code.CONTRACTOR)[0])
        return user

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

    def make_offer(self, contractor=None, order=None, **overrides):
        data = {
            "order": order or self.order,
            "contractor": contractor or self.contractor,
            "price": Decimal("150.00"),
            "proposed_date": date(2026, 12, 10),
        }
        data.update(overrides)
        return Offer.objects.create(**data)

    def offer_payload(self, **overrides):
        data = {
            "price": "150.00",
            "proposed_date": (timezone.localdate() + timedelta(days=3)).isoformat(),
            "comment": "Mogę przyjechać rano",
        }
        data.update(overrides)
        return data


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
        self.make_order(created_by=self.contractor)
        self.client.force_authenticate(self.contractor)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in response.data], [self.order.id])

    def test_user_without_contractor_role_is_forbidden(self):
        self.client.force_authenticate(self.client_user)

        self.assertEqual(
            self.client.get(self.url).status_code, status.HTTP_403_FORBIDDEN
        )
        response = self.client.post(
            reverse("order-offers", args=[self.order.id]), self.offer_payload()
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Offer.objects.exists())

    def test_excludes_orders_with_my_active_offer(self):
        offer = self.make_offer()
        self.client.force_authenticate(self.contractor)

        self.assertEqual(self.client.get(self.url).data, [])

        offer.status = Offer.Status.WITHDRAWN
        offer.save(update_fields=["status"])
        response = self.client.get(self.url)

        self.assertEqual([item["id"] for item in response.data], [self.order.id])

    def test_other_contractors_offer_does_not_hide_order(self):
        self.make_offer(contractor=self.other_contractor)
        self.client.force_authenticate(self.contractor)

        response = self.client.get(self.url)

        self.assertEqual([item["id"] for item in response.data], [self.order.id])


class MyOffersApiTests(OffersApiTestCase):
    url = reverse("my-offers")

    def test_contractor_gets_own_offers_and_visit_id_after_acceptance(self):
        offer = self.make_offer()
        self.make_offer(contractor=self.other_contractor)
        self.client.force_authenticate(self.contractor)

        before = self.client.get(self.url)

        self.assertEqual(before.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in before.data], [offer.id])
        self.assertIsNone(before.data[0]["visit_id"])
        self.assertEqual(before.data[0]["order_city"], "Warszawa")
        self.assertEqual(before.data[0]["order_category_name"], "Hydraulika")
        for field in ADDRESS_FIELDS:
            self.assertNotIn(field, before.data[0])

        visit = services.accept_offer(
            offer_id=offer.id,
            user=self.client_user,
            payment_method=Order.PaymentMethod.CASH,
        )
        after = self.client.get(self.url)

        self.assertEqual(after.data[0]["status"], Offer.Status.ACCEPTED)
        self.assertEqual(after.data[0]["visit_id"], visit.id)
        visit_response = self.client.get(
            reverse("visit-detail", args=[after.data[0]["visit_id"]])
        )
        self.assertEqual(visit_response.status_code, status.HTTP_200_OK)

    def test_cancelled_visit_is_not_reported(self):
        offer = self.make_offer()
        visit = services.accept_offer(
            offer_id=offer.id,
            user=self.client_user,
            payment_method=Order.PaymentMethod.CASH,
        )
        visit.status = Visit.Status.CANCELLED
        visit.cancel_reason = "Zmiana terminu"
        visit.save(update_fields=["status", "cancel_reason"])
        self.client.force_authenticate(self.contractor)

        response = self.client.get(self.url)

        self.assertIsNone(response.data[0]["visit_id"])

    def test_requires_authentication(self):
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class SubmitOfferApiTests(OffersApiTestCase):
    def url(self, order=None):
        return reverse("order-offers", args=[(order or self.order).id])

    def test_contractor_submits_offer(self):
        self.client.force_authenticate(self.contractor)

        response = self.client.post(self.url(), self.offer_payload())

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["status"], Offer.Status.SUBMITTED)
        self.assertEqual(response.data["contractor"], self.contractor.id)
        self.assertEqual(Offer.objects.filter(order=self.order).count(), 1)

    def test_second_active_offer_of_same_contractor_is_rejected(self):
        self.make_offer()
        self.client.force_authenticate(self.contractor)

        response = self.client.post(self.url(), self.offer_payload())

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Offer.objects.filter(order=self.order).count(), 1)

    def test_new_offer_allowed_after_withdrawal(self):
        self.make_offer(status=Offer.Status.WITHDRAWN)
        self.client.force_authenticate(self.contractor)

        response = self.client.post(self.url(), self.offer_payload())

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_cannot_offer_on_own_order(self):
        self.client.force_authenticate(self.client_user)

        response = self.client.post(self.url(), self.offer_payload())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Offer.objects.exists())

    def test_cannot_offer_on_order_not_awaiting_offers(self):
        assigned = self.make_order(status=Order.Status.ASSIGNED)
        self.client.force_authenticate(self.contractor)

        response = self.client.post(self.url(assigned), self.offer_payload())

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_rejects_non_positive_price_and_past_date(self):
        self.client.force_authenticate(self.contractor)
        yesterday = (timezone.localdate() - timedelta(days=1)).isoformat()

        response = self.client.post(
            self.url(), self.offer_payload(price="0.00", proposed_date=yesterday)
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("price", response.data)
        self.assertIn("proposed_date", response.data)

    def test_unknown_order_returns_404(self):
        self.client.force_authenticate(self.contractor)

        response = self.client.post(
            reverse("order-offers", args=[999999]), self.offer_payload()
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


class ListOrderOffersApiTests(OffersApiTestCase):
    def setUp(self):
        super().setUp()
        self.make_offer()
        self.make_offer(contractor=self.other_contractor, price=Decimal("120.00"))
        self.url = reverse("order-offers", args=[self.order.id])

    def test_order_author_sees_all_offers(self):
        self.client.force_authenticate(self.client_user)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 2)

    def test_contractor_and_stranger_cannot_list_offers(self):
        for user in (self.contractor, self.stranger):
            self.client.force_authenticate(user)

            response = self.client.get(self.url)

            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class WithdrawOfferApiTests(OffersApiTestCase):
    def url(self, offer):
        return reverse("offer-withdraw", args=[offer.id])

    def test_author_withdraws_submitted_offer(self):
        offer = self.make_offer()
        self.client.force_authenticate(self.contractor)

        response = self.client.post(self.url(offer))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        offer.refresh_from_db()
        self.assertEqual(offer.status, Offer.Status.WITHDRAWN)

    def test_other_user_cannot_withdraw(self):
        offer = self.make_offer()
        for user in (self.other_contractor, self.client_user):
            self.client.force_authenticate(user)

            response = self.client.post(self.url(offer))

            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        offer.refresh_from_db()
        self.assertEqual(offer.status, Offer.Status.SUBMITTED)

    def test_cannot_withdraw_offer_that_is_not_submitted(self):
        offer = self.make_offer(status=Offer.Status.ACCEPTED)
        self.client.force_authenticate(self.contractor)

        response = self.client.post(self.url(offer))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        offer.refresh_from_db()
        self.assertEqual(offer.status, Offer.Status.ACCEPTED)


class AcceptOfferApiTests(OffersApiTestCase):
    def setUp(self):
        super().setUp()
        self.offer = self.make_offer()
        self.other_offer = self.make_offer(
            contractor=self.other_contractor, price=Decimal("120.00")
        )
        self.withdrawn_offer = self.make_offer(
            contractor=self.stranger, status=Offer.Status.WITHDRAWN
        )

    def accept(self, offer, user=None, payment_method="CASH"):
        self.client.force_authenticate(user or self.client_user)
        data = {} if payment_method is None else {"payment_method": payment_method}
        return self.client.post(reverse("offer-accept", args=[offer.id]), data)

    def test_author_accepts_offer(self):
        response = self.accept(self.offer, payment_method="ONLINE")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["offer"]["status"], Offer.Status.ACCEPTED)

        self.offer.refresh_from_db()
        self.other_offer.refresh_from_db()
        self.withdrawn_offer.refresh_from_db()
        self.assertEqual(self.offer.status, Offer.Status.ACCEPTED)
        self.assertEqual(self.other_offer.status, Offer.Status.REJECTED)
        self.assertEqual(self.withdrawn_offer.status, Offer.Status.WITHDRAWN)

        self.order.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.ASSIGNED)
        self.assertEqual(self.order.contractor, self.contractor)
        self.assertEqual(self.order.payment_method, Order.PaymentMethod.ONLINE)

        visit = Visit.objects.get(offer=self.offer)
        self.assertEqual(response.data["visit_id"], visit.id)
        self.assertEqual(response.data["offer"]["visit_id"], visit.id)

        self.client.force_authenticate(self.client_user)
        offers = self.client.get(reverse("order-offers", args=[self.order.id])).data
        visit_ids = {item["id"]: item["visit_id"] for item in offers}
        self.assertEqual(visit_ids[self.offer.id], visit.id)
        self.assertIsNone(visit_ids[self.other_offer.id])
        self.assertRegex(visit.code, r"^\d{4}$")
        self.assertEqual(visit.scheduled_date, self.offer.proposed_date)
        self.assertEqual(visit.status, Visit.Status.SCHEDULED)

    def test_second_acceptance_is_impossible(self):
        self.assertEqual(self.accept(self.offer).status_code, status.HTTP_200_OK)

        other_response = self.accept(self.other_offer)
        same_again_response = self.accept(self.offer)

        self.assertEqual(other_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(same_again_response.status_code, status.HTTP_400_BAD_REQUEST)
        accepted = Offer.objects.filter(order=self.order, status=Offer.Status.ACCEPTED)
        self.assertEqual(accepted.count(), 1)
        self.assertEqual(Visit.objects.count(), 1)
        self.order.refresh_from_db()
        self.assertEqual(self.order.contractor, self.contractor)

    def test_non_author_cannot_accept(self):
        for user in (self.contractor, self.stranger):
            response = self.accept(self.offer, user=user)

            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        self.offer.refresh_from_db()
        self.order.refresh_from_db()
        self.assertEqual(self.offer.status, Offer.Status.SUBMITTED)
        self.assertEqual(self.order.status, Order.Status.AWAITING_OFFERS)
        self.assertFalse(Visit.objects.exists())

    def test_cannot_accept_withdrawn_offer(self):
        response = self.accept(self.withdrawn_offer)

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(Visit.objects.exists())

    def test_payment_method_is_required_and_validated(self):
        for payment_method in (None, "BITCOIN"):
            response = self.accept(self.offer, payment_method=payment_method)

            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn("payment_method", response.data)

        self.offer.refresh_from_db()
        self.assertEqual(self.offer.status, Offer.Status.SUBMITTED)

    def test_unknown_offer_returns_404(self):
        self.client.force_authenticate(self.client_user)

        response = self.client.post(
            reverse("offer-accept", args=[999999]), {"payment_method": "CASH"}
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


class VisitDetailApiTests(OffersApiTestCase):
    def setUp(self):
        super().setUp()
        self.offer = self.make_offer()
        self.rejected_offer = self.make_offer(contractor=self.other_contractor)
        self.visit = services.accept_offer(
            offer_id=self.offer.id,
            user=self.client_user,
            payment_method=Order.PaymentMethod.ONLINE,
        )
        self.url = reverse("visit-detail", args=[self.visit.id])

    def test_order_author_and_chosen_contractor_see_code_and_address(self):
        for user in (self.client_user, self.contractor):
            self.client.force_authenticate(user)

            response = self.client.get(self.url)

            self.assertEqual(response.status_code, status.HTTP_200_OK)
            self.assertEqual(response.data["code"], self.visit.code)
            self.assertEqual(response.data["street"], "Puławska")
            self.assertEqual(response.data["building_number"], "15")
            self.assertEqual(response.data["apartment_number"], "4")
            self.assertEqual(response.data["postal_code"], "02-515")
            self.assertEqual(response.data["contractor"], self.contractor.id)

    def test_stranger_does_not_see_code(self):
        for user in (self.stranger, self.other_contractor):
            self.client.force_authenticate(user)

            response = self.client.get(self.url)

            self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
            self.assertNotIn("code", response.data)
            self.assertNotIn(self.visit.code, str(response.content, "utf-8"))

    def test_requires_authentication(self):
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class AddressVisibilityApiTests(OffersApiTestCase):
    """Wykonawca przed akceptacją swojej oferty nie widzi pełnego adresu."""

    def assert_no_address(self, response):
        body = str(response.content, "utf-8")
        for value in ("Puławska", "02-515"):
            self.assertNotIn(value, body)

    def test_contractor_does_not_see_address_before_acceptance(self):
        self.client.force_authenticate(self.contractor)

        self.assert_no_address(self.client.get(reverse("open-orders")))
        submit_response = self.client.post(
            reverse("order-offers", args=[self.order.id]), self.offer_payload()
        )
        self.assertEqual(submit_response.status_code, status.HTTP_201_CREATED)
        self.assert_no_address(submit_response)
        self.assertFalse(Visit.objects.exists())

    def test_rejected_contractor_never_gets_address(self):
        chosen = self.make_offer(contractor=self.other_contractor)
        self.make_offer()
        visit = services.accept_offer(
            offer_id=chosen.id,
            user=self.client_user,
            payment_method=Order.PaymentMethod.ONLINE,
        )
        self.client.force_authenticate(self.contractor)

        response = self.client.get(reverse("visit-detail", args=[visit.id]))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assert_no_address(response)


class PhoneOrderConsultantApiTests(OffersApiTestCase):
    """Zlecenie telefoniczne prowadzi każdy konsultant, nie tylko ten, który je przyjął."""

    def setUp(self):
        super().setUp()
        consultant_role = Role.objects.get_or_create(code=Role.Code.CONSULTANT)[0]
        self.author_consultant = self.make_user("konsultant1")
        self.other_consultant = self.make_user("konsultant2")
        for consultant in (self.author_consultant, self.other_consultant):
            consultant.roles.add(consultant_role)
        self.order = self.make_order(
            created_by=self.author_consultant,
            channel=Order.Channel.PHONE,
            # Taki status nadaje create_order zleceniom telefonicznym
            status=Order.Status.AWAITING_CONTRACTOR,
            recipient_name="Jan Dzwoniący",
            recipient_phone="600100200",
            recipient_consent=True,
            quoted_price=Decimal("100.00"),
        )
        self.offer = self.make_offer()

    def test_other_consultant_runs_phone_order_to_completion(self):
        # Wykonawca widzi zlecenie telefoniczne i składa do niego ofertę
        self.client.force_authenticate(self.other_contractor)
        response = self.client.get(reverse("open-orders"))
        self.assertIn(self.order.id, [item["id"] for item in response.data])
        response = self.client.post(
            reverse("order-offers", args=[self.order.id]), self.offer_payload()
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        self.client.force_authenticate(self.other_consultant)

        response = self.client.get(reverse("order-offers", args=[self.order.id]))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 2)

        response = self.client.post(
            reverse("offer-accept", args=[self.offer.id]), {"payment_method": "CASH"}
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        visit_id = response.data["visit_id"]

        # Konsultant widzi kod, żeby podyktować go dzwoniącemu (WU-27)
        response = self.client.get(reverse("visit-detail", args=[visit_id]))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["code"]), 4)
        self.assertEqual(response.data["order_channel"], Order.Channel.PHONE)

        # Przy gotówce wykonawca najpierw wpłaca prowizję (WU-21)
        services.pay_cash_commission(visit_id=visit_id, user=self.contractor)
        services.start_visit(visit_id=visit_id, user=self.contractor)
        services.finish_visit(visit_id=visit_id, user=self.contractor)

        confirm_url = reverse("visit-confirm", args=[visit_id])
        for step in ("P1", "P2"):
            response = self.client.post(confirm_url, {"step": step, "answer": True})
            self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.COMPLETED)

        # Ocenę wystawia konsultant w imieniu dzwoniącego (review_visit)
        response = self.client.post(
            reverse("visit-review", args=[visit_id]), {"rating": 5}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["review"]["rating"], 5)

    def test_user_without_consultant_role_cannot_manage_phone_order(self):
        self.client.force_authenticate(self.client_user)

        response = self.client.get(reverse("order-offers", args=[self.order.id]))
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        visit = services.accept_offer(
            offer_id=self.offer.id,
            user=self.other_consultant,
            payment_method=Order.PaymentMethod.CASH,
        )
        response = self.client.get(reverse("visit-detail", args=[visit.id]))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


class VisitLifecycleApiTests(OffersApiTestCase):
    def setUp(self):
        super().setUp()
        offer = self.make_offer()
        self.visit = services.accept_offer(
            offer_id=offer.id,
            user=self.client_user,
            payment_method=Order.PaymentMethod.ONLINE,
        )

    def post(self, user, name):
        self.client.force_authenticate(user)
        return self.client.post(reverse(name, args=[self.visit.id]))

    def test_contractor_starts_and_finishes_visit(self):
        response = self.post(self.contractor, "visit-start")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], Visit.Status.IN_PROGRESS)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.IN_PROGRESS)

        response = self.post(self.contractor, "visit-finish")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data["order_status"], Order.Status.AWAITING_ACCEPTANCE
        )
        self.visit.refresh_from_db()
        self.order.refresh_from_db()
        self.assertEqual(self.visit.status, Visit.Status.COMPLETED)
        self.assertGreaterEqual(self.visit.finished_at, self.visit.started_at)
        self.assertEqual(self.order.status, Order.Status.AWAITING_ACCEPTANCE)
        # Ponowny start zakończonej wizyty jest niemożliwy
        self.assertEqual(
            self.post(self.contractor, "visit-start").status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_only_chosen_contractor_can_start_visit(self):
        self.assertEqual(
            self.post(self.client_user, "visit-start").status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.post(self.stranger, "visit-start").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.post(self.contractor, "visit-finish").status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.visit.refresh_from_db()
        self.assertEqual(self.visit.status, Visit.Status.SCHEDULED)


class ConfirmVisitApiTests(OffersApiTestCase):
    def setUp(self):
        super().setUp()
        offer = self.make_offer()
        self.visit = services.accept_offer(
            offer_id=offer.id,
            user=self.client_user,
            payment_method=Order.PaymentMethod.ONLINE,
        )
        services.start_visit(visit_id=self.visit.id, user=self.contractor)
        services.finish_visit(visit_id=self.visit.id, user=self.contractor)

    def confirm(self, step, answer, user=None, **extra):
        self.client.force_authenticate(user or self.client_user)
        return self.client.post(
            reverse("visit-confirm", args=[self.visit.id]),
            {"step": step, "answer": answer, **extra},
            format="json",
        )

    def test_p1_and_p2_yes_complete_order(self):
        # P2 przed P1 jest niemożliwe
        self.assertEqual(
            self.confirm("P2", True).status_code, status.HTTP_400_BAD_REQUEST
        )

        response = self.confirm("P1", True)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["p1_answer"])
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.AWAITING_ACCEPTANCE)

        self.assertEqual(self.confirm("P2", True).status_code, status.HTTP_200_OK)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.COMPLETED)

    def test_p1_no_goes_to_clarification_and_only_client_can_answer(self):
        self.assertEqual(
            self.confirm("P1", True, user=self.contractor).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        missing = self.confirm("P1", False, complaint_description="   ")
        self.assertEqual(missing.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("complaint_description", missing.data)

        response = self.confirm(
            "P1", False, complaint_description="Wykonawca nie wykonał usługi."
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        self.order.refresh_from_db()
        self.visit.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.UNDER_CLARIFICATION)
        self.assertEqual(
            self.visit.complaint_description, "Wykonawca nie wykonał usługi."
        )
        self.assertEqual(
            self.confirm("P2", True).status_code, status.HTTP_400_BAD_REQUEST
        )

    def test_p1_no_saves_description_and_optional_photo(self):
        with tempfile.TemporaryDirectory() as media_dir:
            with override_settings(MEDIA_ROOT=media_dir):
                image_buffer = io.BytesIO()
                Image.new("RGB", (10, 10), color="red").save(image_buffer, format="PNG")
                photo = SimpleUploadedFile(
                    "brak_pracy.png", image_buffer.getvalue(), content_type="image/png"
                )

                self.client.force_authenticate(self.client_user)
                response = self.client.post(
                    reverse("visit-confirm", args=[self.visit.id]),
                    {
                        "step": "P1",
                        "answer": False,
                        "complaint_description": "  Praca nie została zaczęta.  ",
                        "complaint_photo": photo,
                    },
                    format="multipart",
                )

                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(
                    response.data["complaint_description"],
                    "Praca nie została zaczęta.",
                )
                self.assertIn("brak_pracy", response.data["complaint_photo"])
                self.order.refresh_from_db()
                self.visit.refresh_from_db()
                self.assertEqual(self.order.status, Order.Status.UNDER_CLARIFICATION)
                self.assertEqual(
                    self.visit.complaint_description, "Praca nie została zaczęta."
                )
                self.assertTrue(bool(self.visit.complaint_photo))

    def test_p2_no_opens_complaint(self):
        self.confirm("P1", True)

        missing = self.confirm("P2", False, complaint_description="   ")
        self.assertEqual(missing.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("complaint_description", missing.data)

        response = self.confirm(
            "P2", False, complaint_description="Nieszczelna uszczelka."
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        self.order.refresh_from_db()
        self.visit.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.COMPLAINT)
        self.assertIs(self.visit.p2_answer, False)
        self.assertEqual(self.visit.complaint_description, "Nieszczelna uszczelka.")

    def test_p2_no_saves_optional_complaint_description_and_photo(self):
        self.confirm("P1", True)

        with tempfile.TemporaryDirectory() as media_dir:
            with override_settings(MEDIA_ROOT=media_dir):
                image_buffer = io.BytesIO()
                Image.new("RGB", (10, 10), color="red").save(image_buffer, format="PNG")
                photo = SimpleUploadedFile(
                    "usterka.png", image_buffer.getvalue(), content_type="image/png"
                )

                self.client.force_authenticate(self.client_user)
                response = self.client.post(
                    reverse("visit-confirm", args=[self.visit.id]),
                    {
                        "step": "P2",
                        "answer": False,
                        "complaint_description": "  Kran nadal kapie.  ",
                        "complaint_photo": photo,
                    },
                    format="multipart",
                )

                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(
                    response.data["complaint_description"], "Kran nadal kapie."
                )
                self.assertIn("usterka", response.data["complaint_photo"])
                self.order.refresh_from_db()
                self.visit.refresh_from_db()
                self.assertEqual(self.order.status, Order.Status.COMPLAINT)
                self.assertEqual(self.visit.complaint_description, "Kran nadal kapie.")
                self.assertTrue(bool(self.visit.complaint_photo))


class ReviewVisitApiTests(OffersApiTestCase):
    def setUp(self):
        super().setUp()
        offer = self.make_offer()
        self.visit = services.accept_offer(
            offer_id=offer.id,
            user=self.client_user,
            payment_method=Order.PaymentMethod.ONLINE,
        )
        services.start_visit(visit_id=self.visit.id, user=self.contractor)
        services.finish_visit(visit_id=self.visit.id, user=self.contractor)

    def review(self, payload, user=None):
        self.client.force_authenticate(user or self.client_user)
        return self.client.post(
            reverse("visit-review", args=[self.visit.id]),
            payload,
            format="json",
        )

    def test_client_can_review_completed_visit_once_and_order_detail_exposes_review(
        self,
    ):
        services.confirm_visit(
            visit_id=self.visit.id, user=self.client_user, step="P1", answer=True
        )
        services.confirm_visit(
            visit_id=self.visit.id, user=self.client_user, step="P2", answer=True
        )

        response = self.review({"rating": 5, "comment": "  Szybko i dokładnie.  "})
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["review"]["rating"], 5)
        self.assertEqual(response.data["review"]["comment"], "Szybko i dokładnie.")

        # Druga ocena tej samej wizyty jest odrzucana
        duplicate = self.review({"rating": 4})
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)

        # Szczegóły zlecenia również zwracają wystawioną ocenę
        order_response = self.client.get(reverse("order-detail", args=[self.order.id]))
        self.assertEqual(order_response.status_code, status.HTTP_200_OK)
        self.assertEqual(order_response.data["review"]["rating"], 5)
        self.assertEqual(
            order_response.data["review"]["comment"], "Szybko i dokładnie."
        )

    def test_cannot_review_before_p2_yes(self):
        self.assertEqual(
            self.review({"rating": 5}).status_code, status.HTTP_400_BAD_REQUEST
        )

        services.confirm_visit(
            visit_id=self.visit.id, user=self.client_user, step="P1", answer=True
        )
        self.assertEqual(
            self.review({"rating": 5}).status_code, status.HTTP_400_BAD_REQUEST
        )

        services.confirm_visit(
            visit_id=self.visit.id,
            user=self.client_user,
            step="P2",
            answer=False,
            complaint_description="Wymaga poprawy.",
        )
        self.assertEqual(
            self.review({"rating": 1}).status_code, status.HTTP_400_BAD_REQUEST
        )

    def test_only_client_can_review_and_stranger_gets_404(self):
        services.confirm_visit(
            visit_id=self.visit.id, user=self.client_user, step="P1", answer=True
        )
        services.confirm_visit(
            visit_id=self.visit.id, user=self.client_user, step="P2", answer=True
        )

        self.assertEqual(
            self.review({"rating": 5}, user=self.contractor).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.review({"rating": 5}, user=self.stranger).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_rejects_out_of_range_rating(self):
        services.confirm_visit(
            visit_id=self.visit.id, user=self.client_user, step="P1", answer=True
        )
        services.confirm_visit(
            visit_id=self.visit.id, user=self.client_user, step="P2", answer=True
        )

        for bad_rating in (0, 6):
            response = self.review({"rating": bad_rating})
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn("rating", response.data)


class ResolveOrderIssueApiTests(OffersApiTestCase):
    def setUp(self):
        super().setUp()
        self.consultant = self.make_user("konsultant")
        self.consultant.roles.add(
            Role.objects.get_or_create(code=Role.Code.CONSULTANT)[0]
        )
        offer = self.make_offer()
        self.visit = services.accept_offer(
            offer_id=offer.id,
            user=self.client_user,
            payment_method=Order.PaymentMethod.ONLINE,
        )
        services.start_visit(visit_id=self.visit.id, user=self.contractor)
        services.finish_visit(visit_id=self.visit.id, user=self.contractor)
        services.confirm_visit(
            visit_id=self.visit.id, user=self.client_user, step="P1", answer=True
        )

    def resolve(self, payload, user=None):
        self.client.force_authenticate(user or self.consultant)
        return self.client.post(
            reverse("consultant-order-resolve", args=[self.order.id]),
            payload,
            format="json",
        )

    def test_consultant_closes_complaint(self):
        services.confirm_visit(
            visit_id=self.visit.id,
            user=self.client_user,
            step="P2",
            answer=False,
            complaint_description="Kran nadal cieknie",
        )

        response = self.resolve({"decision": "CLOSED", "note": "  Zwrot części.  "})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.order.refresh_from_db()
        self.visit.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.COMPLETED)
        self.assertEqual(self.visit.resolution, Visit.Resolution.CLOSED)
        self.assertEqual(self.visit.resolution_note, "Zwrot części.")
        self.assertEqual(self.visit.resolved_by, self.consultant)
        # Po reklamacji P2 != Tak, więc zleceniodawca nie dostaje formularza oceny
        self.client.force_authenticate(self.client_user)
        detail = self.client.get(reverse("order-detail", args=[self.order.id]))
        self.assertFalse(detail.data["can_review"])

    def test_consultant_orders_rework_visit(self):
        services.confirm_visit(
            visit_id=self.visit.id,
            user=self.client_user,
            step="P2",
            answer=False,
            complaint_description="Kran nadal cieknie",
        )
        rework_date = timezone.localdate() + timedelta(days=2)

        response = self.resolve(
            {
                "decision": "REWORK",
                "note": "Wykonawca poprawi uszczelkę",
                "rework_date": rework_date.isoformat(),
            }
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.ASSIGNED)
        new_visit = Visit.objects.exclude(pk=self.visit.pk).get(offer=self.visit.offer)
        self.assertEqual(new_visit.status, Visit.Status.SCHEDULED)
        self.assertEqual(new_visit.scheduled_date, rework_date)
        # Wykonawca może zacząć wizytę poprawkową zwykłym przepływem
        services.start_visit(visit_id=new_visit.id, user=self.contractor)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.IN_PROGRESS)

    def complain(self):
        services.confirm_visit(
            visit_id=self.visit.id,
            user=self.client_user,
            step="P2",
            answer=False,
            complaint_description="Wymieniono tylko jeden kran z dwóch",
        )

    def test_partial_work_settles_agreed_amount(self):
        self.complain()

        response = self.resolve(
            {
                "decision": "PARTIAL",
                "note": "Jeden kran z dwóch",
                "agreed_amount": "100",
            }
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.COMPLETED)
        payments = self.visit.offer.payments.order_by("pk")
        # Prowizja raz, od ceny 150 zł; 50 zł różnicy wraca do klienta; wypłata 100 - 15
        self.assertEqual(
            [(p.kind, str(p.amount)) for p in payments],
            [
                ("CLIENT_HOLD", "150.00"),
                ("COMMISSION", "15.00"),
                ("REFUND", "50.00"),
                ("PAYOUT", "85.00"),
            ],
        )

    def test_partial_rejects_amount_not_below_price(self):
        self.complain()

        response = self.resolve(
            {"decision": "PARTIAL", "note": "Jeden kran", "agreed_amount": "150"}
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("agreed_amount", response.data)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.COMPLAINT)

    def test_rejects_order_without_issue_and_non_consultant(self):
        payload = {"decision": "CLOSED", "note": "Zamykam"}

        self.assertEqual(self.resolve(payload).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            self.resolve(payload, user=self.client_user).status_code,
            status.HTTP_403_FORBIDDEN,
        )


class OnlinePaymentSimulationTests(OffersApiTestCase):
    """WF-13: blokada przy wyborze oferty, prowizja po P1, wypłata po P2."""

    def setUp(self):
        super().setUp()
        offer = self.make_offer(price=Decimal("150.00"))
        self.visit = services.accept_offer(
            offer_id=offer.id,
            user=self.client_user,
            payment_method=Order.PaymentMethod.ONLINE,
        )
        services.start_visit(visit_id=self.visit.id, user=self.contractor)
        services.finish_visit(visit_id=self.visit.id, user=self.contractor)

    def confirm(self, step, answer, **extra):
        services.confirm_visit(
            visit_id=self.visit.id,
            user=self.client_user,
            step=step,
            answer=answer,
            **extra,
        )

    def payments(self):
        self.client.force_authenticate(self.contractor)
        response = self.client.get(reverse("visit-detail", args=[self.visit.id]))
        return [(row["kind"], row["amount"]) for row in response.data["payments"]]

    def test_online_flow_holds_charges_commission_and_pays_out(self):
        self.confirm("P1", True)
        self.confirm("P2", True)

        self.assertEqual(
            self.payments(),
            [
                ("CLIENT_HOLD", "150.00"),
                ("COMMISSION", "15.00"),
                ("PAYOUT", "135.00"),
            ],
        )

    def test_complaint_holds_payout(self):
        self.confirm("P1", True)
        self.confirm("P2", False, complaint_description="Kran nadal cieknie")

        self.assertEqual(
            self.payments(), [("CLIENT_HOLD", "150.00"), ("COMMISSION", "15.00")]
        )


class CashCommissionTests(OffersApiTestCase):
    """WU-21: przy gotówce wykonawca wpłaca prowizję, zanim pozna adres."""

    def setUp(self):
        super().setUp()
        offer = self.make_offer(price=Decimal("150.00"))
        self.visit = services.accept_offer(
            offer_id=offer.id,
            user=self.client_user,
            payment_method=Order.PaymentMethod.CASH,
        )
        self.client.force_authenticate(self.contractor)

    def post(self, name):
        return self.client.post(reverse(name, args=[self.visit.id]))

    def test_address_and_start_unlock_after_commission(self):
        before = self.client.get(reverse("visit-detail", args=[self.visit.id]))
        self.assertTrue(before.data["commission_due"])
        self.assertEqual(before.data["commission_amount"], "15.00")
        self.assertIsNone(before.data["street"])
        # Szczegóły zlecenia też nie zdradzają adresu przed wpłatą
        order_url = reverse("order-detail", args=[self.order.id])
        order_before = self.client.get(order_url)
        self.assertEqual(order_before.status_code, status.HTTP_200_OK)
        self.assertIsNone(order_before.data["street"])
        self.assertIsNone(order_before.data["photo"])
        self.assertEqual(
            self.post("visit-start").status_code, status.HTTP_400_BAD_REQUEST
        )

        paid = self.post("visit-pay-commission")

        self.assertEqual(paid.status_code, status.HTTP_200_OK)
        self.assertFalse(paid.data["commission_due"])
        self.assertEqual(paid.data["street"], "Puławska")
        self.assertEqual(self.client.get(order_url).data["street"], "Puławska")
        self.assertEqual(paid.data["payments"][0]["kind"], "CASH_COMMISSION")
        self.assertEqual(self.post("visit-start").status_code, status.HTTP_200_OK)

    def test_client_always_sees_address_and_cannot_pay(self):
        self.client.force_authenticate(self.client_user)

        response = self.client.get(reverse("visit-detail", args=[self.visit.id]))

        self.assertEqual(response.data["street"], "Puławska")
        self.assertEqual(
            self.post("visit-pay-commission").status_code, status.HTTP_403_FORBIDDEN
        )


class CancelVisitApiTests(OffersApiTestCase):
    """SC-01 i SC-02: anulowana wizyta cofa zlecenie do wyboru wykonawcy."""

    def setUp(self):
        super().setUp()
        self.offer = self.make_offer(proposed_date=timezone.localdate())
        self.other_offer = self.make_offer(contractor=self.other_contractor)

    def accept(self, payment_method):
        return services.accept_offer(
            offer_id=self.offer.id,
            user=self.client_user,
            payment_method=payment_method,
        )

    def cancel(self, visit, user, kind):
        self.client.force_authenticate(user)
        return self.client.post(
            reverse("visit-cancel", args=[visit.id]),
            {"kind": kind, "reason": "Nikt się nie pojawił"},
        )

    def test_no_show_reopens_order_and_refunds_client(self):
        visit = self.accept(Order.PaymentMethod.ONLINE)

        response = self.cancel(visit, self.client_user, "NO_SHOW")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], Visit.Status.CANCELLED)
        self.assertIsNone(response.data["code"])
        # Historia rozliczeń zostaje widoczna, choć zlecenie nie ma już metody płatności
        self.assertEqual(response.data["payment_method"], Order.PaymentMethod.ONLINE)
        self.assertEqual(
            [row["kind"] for row in response.data["payments"]],
            ["CLIENT_HOLD", "REFUND"],
        )
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.AWAITING_OFFERS)
        self.assertIsNone(self.order.contractor)
        self.offer.refresh_from_db()
        self.other_offer.refresh_from_db()
        self.assertEqual(self.offer.status, Offer.Status.REJECTED)
        self.assertEqual(self.other_offer.status, Offer.Status.SUBMITTED)
        # Zleceniodawca od razu wybiera kolejną ofertę, nowa wizyta ma nowy kod
        new_visit = services.accept_offer(
            offer_id=self.other_offer.id,
            user=self.client_user,
            payment_method=Order.PaymentMethod.CASH,
        )
        self.assertEqual(new_visit.status, Visit.Status.SCHEDULED)
        # Drugie anulowanie nie przywraca oferty wykonawcy, który już nie przyszedł
        self.cancel(new_visit, self.other_contractor, "CANNOT_BE_DONE")
        self.offer.refresh_from_db()
        self.assertEqual(self.offer.status, Offer.Status.REJECTED)

    def test_contractor_cannot_do_job_gets_commission_back(self):
        visit = self.accept(Order.PaymentMethod.CASH)
        services.pay_cash_commission(visit_id=visit.id, user=self.contractor)

        response = self.cancel(visit, self.contractor, "CANNOT_BE_DONE")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [row["kind"] for row in response.data["payments"]],
            ["CASH_COMMISSION", "COMMISSION_REFUND"],
        )
        # Po anulowaniu wykonawca nie widzi już adresu
        self.assertIsNone(response.data["street"])

    def test_cancel_rejected_for_wrong_role_or_stranger(self):
        visit = self.accept(Order.PaymentMethod.ONLINE)

        self.assertEqual(
            self.cancel(visit, self.contractor, "NO_SHOW").status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.cancel(visit, self.client_user, "CANNOT_BE_DONE").status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.cancel(visit, self.stranger, "CANNOT_BE_DONE").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        visit.refresh_from_db()
        self.assertEqual(visit.status, Visit.Status.SCHEDULED)
