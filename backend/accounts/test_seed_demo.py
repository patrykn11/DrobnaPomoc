from io import StringIO

from django.core.management import call_command
from django.test import TestCase

from accounts.models import Role, User
from contractor_verification.models import VerificationQuestion
from offers.models import Offer, Visit
from orders.models import Order


class SeedDemoCommandTests(TestCase):
    def test_creates_demo_data_and_can_run_twice(self):
        call_command("seed_demo", stdout=StringIO())
        call_command("seed_demo", stdout=StringIO())

        self.assertEqual(User.objects.count(), 6)
        for user in User.objects.all():
            self.assertRegex(user.phone_number, r"^\+48[0-9]{9}$")
        self.assertTrue(User.objects.get(username="jan").has_role(Role.Code.CONTRACTOR))
        self.assertTrue(
            User.objects.get(username="marek").has_role(Role.Code.CONTRACTOR)
        )
        self.assertFalse(
            User.objects.get(username="piotr").has_role(Role.Code.CONTRACTOR)
        )
        self.assertTrue(
            User.objects.get(username="konsultant").has_role(Role.Code.CONSULTANT)
        )
        self.assertTrue(User.objects.get(username="admin").has_role(Role.Code.ADMIN))
        self.assertEqual(VerificationQuestion.objects.count(), 3)
        self.assertEqual(
            Order.objects.filter(status=Order.Status.AWAITING_OFFERS).count(), 2
        )
        self.assertEqual(Offer.objects.filter(status=Offer.Status.SUBMITTED).count(), 2)
        visit = Visit.objects.get()
        self.assertEqual(visit.status, Visit.Status.SCHEDULED)
        self.assertEqual(visit.offer.order.status, Order.Status.ASSIGNED)
        self.assertTrue(User.objects.get(username="anna").check_password("Demo1234!"))

    def test_fills_missing_phone_numbers_and_preserves_existing_ones(self):
        call_command("seed_demo", stdout=StringIO())
        User.objects.filter(username="anna").update(phone_number="")
        User.objects.filter(username="jan").update(phone_number="+48600123456")

        call_command("seed_demo", stdout=StringIO())

        self.assertEqual(User.objects.get(username="anna").phone_number, "+48500000001")
        self.assertEqual(User.objects.get(username="jan").phone_number, "+48600123456")
