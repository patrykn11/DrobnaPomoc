from django.urls import reverse

from accounts.models import Role
from offers.models import Offer, Visit

from .models import Order
from .test_api import OrdersApiTestCase


class ConsultantOrdersTests(OrdersApiTestCase):
    def setUp(self):
        super().setUp()
        self.consultant = self.make_user("consultant")
        self.consultant.roles.add(
            Role.objects.get_or_create(code=Role.Code.CONSULTANT)[0]
        )
        self.order = self.make_order(contractor=self.contractor)
        self.closed = self.make_order(
            status=Order.Status.COMPLETED, channel=Order.Channel.PHONE
        )
        self.cancelled = self.make_order(status=Order.Status.CANCELLED)

    def test_only_consultant_can_read_list_and_details(self):
        for user in [None, self.client_user, self.contractor]:
            self.client.force_authenticate(user)
            for url in [
                reverse("consultant-order-list"),
                reverse("consultant-order-detail", args=[self.order.pk]),
            ]:
                self.assertIn(self.client.get(url).status_code, [401, 403])

    def test_filters_include_both_channels(self):
        self.client.force_authenticate(self.consultant)
        for group, expected in [
            ("active", [self.order.pk]),
            ("completed", [self.closed.pk]),
            ("cancelled", [self.cancelled.pk]),
        ]:
            response = self.client.get(
                reverse("consultant-order-list"), {"group": group}
            )
            self.assertEqual(response.status_code, 200)
            self.assertEqual([row["id"] for row in response.data], expected)
        self.assertEqual(len(self.client.get(reverse("consultant-order-list")).data), 3)
        self.assertEqual(
            self.client.get(
                reverse("consultant-order-list"), {"group": "bad"}
            ).status_code,
            400,
        )

    def test_detail_contains_contacts_price_and_visit_without_code(self):
        self.client_user.phone_number = "500600700"
        self.client_user.save()
        self.contractor.phone_number = "600700800"
        self.contractor.save()
        offer = Offer.objects.create(
            order=self.order,
            contractor=self.contractor,
            price="123.45",
            proposed_date=self.order.requested_date,
            status=Offer.Status.ACCEPTED,
        )
        Visit.objects.create(offer=offer, scheduled_date=self.order.requested_date)
        self.client.force_authenticate(self.consultant)
        response = self.client.get(
            reverse("consultant-order-detail", args=[self.order.pk])
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["client_phone"], "500600700")
        self.assertEqual(response.data["contractor_phone"], "600700800")
        self.assertEqual(response.data["offers"][0]["price"], "123.45")
        self.assertNotIn("code", response.data["offers"][0]["visits"][0])
