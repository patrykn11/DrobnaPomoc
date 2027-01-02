from datetime import date
from decimal import Decimal

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.forms import modelform_factory
from django.test import RequestFactory, TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken
from rest_framework_simplejwt.tokens import RefreshToken

from offers.models import Offer, Payment, Visit
from offers.services import (
    accept_offer,
    commission_for,
    confirm_visit,
    finish_visit,
    start_visit,
    submit_offer,
)
from orders.models import Order, ServiceCategory

from .models import ContractorProfile, Role
from .permissions import IsClient


class AccountsApiTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.user = get_user_model().objects.create_user(
            username="jan",
            email="jan@example.com",
            password="haslo123",
            first_name="Jan",
            last_name="Kowalski",
        )

    def test_register(self):
        response = self.client.post(
            reverse("register"),
            {
                "username": "anna",
                "email": "anna@example.com",
                "first_name": "Anna",
                "last_name": "Nowak",
                "phone_number": "+48123456789",
                "password": "haslo123",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertNotIn("password", response.data)
        self.assertEqual(response.data["phone_number"], "+48123456789")

    def test_register_rejects_weak_password(self):
        response = self.client.post(
            reverse("register"),
            {
                "username": "anna",
                "email": "anna@example.com",
                "first_name": "Anna",
                "last_name": "Nowak",
                "password": "123",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_register_rejects_duplicate_email(self):
        response = self.client.post(
            reverse("register"),
            {
                "username": "anna",
                "email": self.user.email,
                "first_name": "Anna",
                "last_name": "Nowak",
                "password": "haslo123",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("email", response.data)
        self.assertEqual(get_user_model().objects.count(), 1)

    def test_login_returns_tokens(self):
        response = self.client.post(
            reverse("login"),
            {
                "username": "jan",
                "password": "haslo123",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)

    def test_login_rejects_wrong_password(self):
        response = self.client.post(
            reverse("login"),
            {
                "username": "jan",
                "password": "wrong-password",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertNotIn("access", response.data)
        self.assertNotIn("refresh", response.data)

    def test_logout_blacklists_refresh_token(self):
        refresh = RefreshToken.for_user(self.user)
        self.client.force_authenticate(user=self.user)

        response = self.client.post(reverse("logout"), {"refresh": str(refresh)})

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertTrue(
            BlacklistedToken.objects.filter(token__jti=refresh["jti"]).exists()
        )

    def test_me_returns_authenticated_user(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.get(reverse("me"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["username"], "jan")
        self.assertEqual(response.data["roles"], [Role.Code.CLIENT])
        self.assertFalse(response.data["is_consultant"])
        self.assertFalse(response.data["is_contractor"])

    def test_new_user_receives_client_role(self):
        request = type("Request", (), {"user": self.user})()

        self.assertTrue(IsClient().has_permission(request, None))

    def test_user_can_have_multiple_roles(self):
        contractor_role, _ = Role.objects.get_or_create(code=Role.Code.CONTRACTOR)
        self.user.roles.add(contractor_role)

        self.assertTrue(self.user.has_role(Role.Code.CLIENT))
        self.assertTrue(self.user.has_role(Role.Code.CONTRACTOR))

    def test_contractor_profile_stores_service_area(self):
        profile = ContractorProfile.objects.create(
            user=self.user,
            city="Warszawa",
            service_radius_km=30,
        )

        self.assertEqual(profile.city, "Warszawa")
        self.assertEqual(profile.service_radius_km, 30)

    def test_change_password_rejects_same_password(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            reverse("change-password"),
            {
                "old_password": "haslo123",
                "new_password": "haslo123",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class ProfileUpdateApiTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="profile-user", email="profile@example.com", password="haslo123"
        )
        self.client.force_authenticate(self.user)

    def test_update_phone_number(self):
        response = self.client.patch(
            reverse("user-update"), {"phone_number": "+48123456789"}
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertEqual(self.user.phone_number, "+48123456789")

    def test_update_rejects_invalid_phone_number(self):
        for number in [
            "random string",
            "12345678",
            "1234567890123456",
            "+48123456789\nx",
        ]:
            with self.subTest(number=number):
                response = self.client.patch(
                    reverse("user-update"), {"phone_number": number}
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn("phone_number", response.data)
                self.user.refresh_from_db()
                self.assertEqual(self.user.phone_number, "")

    def test_phone_number_can_be_cleared(self):
        self.user.phone_number = "+48123456789"
        self.user.save()
        response = self.client.patch(reverse("user-update"), {"phone_number": ""})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertEqual(self.user.phone_number, "")

    def test_update_cannot_change_roles_or_another_user(self):
        other = get_user_model().objects.create_user(
            username="other", email="other@example.com"
        )
        response = self.client.patch(
            reverse("user-update"),
            {
                "id": other.pk,
                "roles": [Role.Code.CONSULTANT],
                "phone_number": "123456789",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        other.refresh_from_db()
        self.assertEqual(self.user.phone_number, "123456789")
        self.assertFalse(self.user.has_role(Role.Code.CONSULTANT))
        self.assertEqual(other.phone_number, "")

    def test_update_endpoints_require_authentication(self):
        self.client.force_authenticate(user=None)
        for name in ["user-update", "contractor-profile-update"]:
            with self.subTest(name=name):
                response = self.client.patch(reverse(name), {})
                self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def make_contractor(self):
        role, _ = Role.objects.get_or_create(code=Role.Code.CONTRACTOR)
        self.user.roles.add(role)
        return ContractorProfile.objects.create(
            user=self.user, city="Warszawa", description="Opis", service_radius_km=10
        )

    def test_contractor_can_partially_update_own_profile(self):
        profile = self.make_contractor()
        other = get_user_model().objects.create_user(
            username="other", email="other@example.com"
        )
        other_profile = ContractorProfile.objects.create(user=other, city="Kraków")
        response = self.client.patch(
            reverse("contractor-profile-update"),
            {"city": "Gdańsk", "service_radius_km": 25, "user": other.pk},
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        profile.refresh_from_db()
        other_profile.refresh_from_db()
        self.assertEqual(profile.city, "Gdańsk")
        self.assertEqual(profile.service_radius_km, 25)
        self.assertEqual(profile.description, "Opis")
        self.assertEqual(profile.user_id, self.user.pk)
        self.assertEqual(other_profile.city, "Kraków")

    def test_non_contractor_cannot_update_profile(self):
        profile = ContractorProfile.objects.create(user=self.user, city="Warszawa")
        response = self.client.patch(
            reverse("contractor-profile-update"), {"city": "Gdańsk"}
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        profile.refresh_from_db()
        self.assertEqual(profile.city, "Warszawa")

    def test_contractor_without_profile_gets_not_found(self):
        role, _ = Role.objects.get_or_create(code=Role.Code.CONTRACTOR)
        self.user.roles.add(role)
        response = self.client.patch(
            reverse("contractor-profile-update"), {"city": "Łódź"}
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_contractor_profile_rejects_invalid_radius(self):
        profile = self.make_contractor()
        response = self.client.patch(
            reverse("contractor-profile-update"), {"service_radius_km": 0}
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        profile.refresh_from_db()
        self.assertEqual(profile.service_radius_km, 10)

    def test_register_rejects_invalid_phone_number(self):
        response = self.client.post(
            reverse("register"),
            {
                "username": "invalid-phone",
                "email": "invalid@example.com",
                "first_name": "Jan",
                "last_name": "Kowalski",
                "password": "haslo123",
                "phone_number": "random string",
            },
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("phone_number", response.data)
        self.assertFalse(
            get_user_model().objects.filter(username="invalid-phone").exists()
        )


class UserAdminRoleTests(TestCase):
    def test_admin_respects_consultant_only_roles_on_create_and_edit(self):
        user_model = get_user_model()
        consultant, _ = Role.objects.get_or_create(code=Role.Code.CONSULTANT)
        form_class = modelform_factory(
            user_model, fields=["username", "email", "roles"]
        )
        request = RequestFactory().post("/admin/accounts/user/")
        model_admin = admin.site._registry[user_model]
        for change in [False, True]:
            with self.subTest(change=change):
                if change:
                    user = user_model.objects.create_user(
                        username="existing", email="existing@example.com"
                    )
                else:
                    user = user_model(username="new", email="new@example.com")
                form = form_class(
                    data={
                        "username": user.username,
                        "email": user.email,
                        "roles": [consultant.pk],
                    },
                    instance=user,
                )
                self.assertTrue(form.is_valid(), form.errors)
                instance = model_admin.save_form(request, form, change)
                model_admin.save_model(request, instance, form, change)
                model_admin.save_related(request, form, [], change)
                self.assertEqual(
                    list(instance.roles.values_list("code", flat=True)),
                    [Role.Code.CONSULTANT],
                )


class DeleteAccountApiTests(APITestCase):
    """WU-03: usunięcie konta anonimizuje dane zamiast fizycznego DELETE."""

    def setUp(self):
        cache.clear()
        self.user = get_user_model().objects.create_user(
            username="anna",
            email="anna@example.com",
            password="haslo123",
            first_name="Anna",
            last_name="Nowak",
            phone_number="500600700",
        )
        self.order = Order.objects.create(
            created_by=self.user,
            category=ServiceCategory.objects.get(name="Hydraulika"),
            description="Cieknący kran",
            requested_date=date(2026, 12, 10),
            street="Puławska",
            building_number="15",
            postal_code="02-515",
            city="Warszawa",
        )
        self.client.force_authenticate(self.user)

    def delete_account(self, password="haslo123"):
        return self.client.delete(reverse("me"), {"password": password}, format="json")

    def test_delete_anonymizes_user_and_blocks_login(self):
        self.order.status = Order.Status.CANCELLED
        self.order.save(update_fields=["status"])
        credentials = {"username": "anna", "password": "haslo123"}
        self.assertEqual(
            self.client.post(reverse("login"), credentials).status_code,
            status.HTTP_200_OK,
        )

        response = self.delete_account()

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_active)
        self.assertEqual(self.user.first_name, "Usunięty")
        self.assertEqual(self.user.phone_number, "")
        self.assertNotIn("anna", self.user.email)
        # Historia zleceń zostaje, ale bez danych osobowych
        self.assertTrue(Order.objects.filter(pk=self.order.pk).exists())
        self.client.force_authenticate(None)
        login = self.client.post(reverse("login"), credentials)
        self.assertEqual(login.status_code, status.HTTP_400_BAD_REQUEST)

    def test_delete_rejected_with_active_order_or_wrong_password(self):
        self.assertEqual(
            self.delete_account(password="zle").status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        response = self.delete_account()

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.user.refresh_from_db()
        self.assertTrue(self.user.is_active)


class AdminSettingsAndCategoriesApiTests(APITestCase):
    def setUp(self):
        user_model = get_user_model()
        self.regular_user = user_model.objects.create_user(
            username="klient", email="klient@example.com", password="haslo123"
        )
        self.admin_user = user_model.objects.create_user(
            username="admin", email="admin@example.com", password="haslo123"
        )
        self.admin_user.roles.add(Role.objects.get_or_create(code=Role.Code.ADMIN)[0])

    def test_requires_admin_role(self):
        self.client.force_authenticate(self.regular_user)
        self.assertEqual(
            self.client.get(reverse("admin-settings")).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get(reverse("admin-category-list")).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_admin_updates_commission_rate_used_in_settlements(self):
        contractor = get_user_model().objects.create_user(
            username="wykonawca", email="wyk@example.com", password="haslo123"
        )
        contractor.roles.add(Role.objects.get_or_create(code=Role.Code.CONTRACTOR)[0])
        category = ServiceCategory.objects.get(name="Hydraulika")
        first_order = Order.objects.create(
            created_by=self.regular_user,
            category=category,
            description="Pierwsze zlecenie",
            requested_date=date(2027, 1, 15),
            street="Puławska",
            building_number="15",
            postal_code="02-515",
            city="Warszawa",
        )
        first_offer = submit_offer(
            order_id=first_order.id,
            contractor=contractor,
            price=Decimal("200.00"),
            proposed_date=date(2027, 1, 16),
        )
        visit = accept_offer(
            offer_id=first_offer.id,
            user=self.regular_user,
            payment_method=Order.PaymentMethod.ONLINE,
        )

        self.client.force_authenticate(self.admin_user)
        self.assertEqual(
            self.client.get(reverse("admin-settings")).data,
            {"commission_percent": "10.00"},
        )
        for invalid in ("0.00", "120.00"):
            self.assertEqual(
                self.client.patch(
                    reverse("admin-settings"),
                    {"commission_percent": invalid},
                    format="json",
                ).status_code,
                status.HTTP_400_BAD_REQUEST,
            )

        response = self.client.patch(
            reverse("admin-settings"), {"commission_percent": "15.00"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, {"commission_percent": "15.00"})
        self.assertEqual(commission_for(Decimal("200.00")), Decimal("30.00"))

        # Już zaakceptowana oferta rozlicza się po stawce z chwili akceptacji (10%)
        start_visit(visit_id=visit.id, user=contractor)
        finish_visit(visit_id=visit.id, user=contractor)
        confirm_visit(visit_id=visit.id, user=self.regular_user, step="P1", answer=True)
        confirm_visit(visit_id=visit.id, user=self.regular_user, step="P2", answer=True)
        payments = dict(first_offer.payments.values_list("kind", "amount"))
        self.assertEqual(payments[Payment.Kind.COMMISSION], Decimal("20.00"))
        self.assertEqual(payments[Payment.Kind.PAYOUT], Decimal("180.00"))

    def test_admin_manages_categories_and_price_ranges(self):
        self.client.force_authenticate(self.admin_user)
        created = self.client.post(
            reverse("admin-category-list"),
            {
                "name": "Opieka nad zwierzętami",
                "min_price": "40.00",
                "max_price": "120.00",
            },
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        category_id = created.data["id"]

        duplicate = self.client.post(
            reverse("admin-category-list"),
            {"name": "opieka nad zwierzętami"},
            format="json",
        )
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)

        invalid_range = self.client.patch(
            reverse("admin-category-detail", args=[category_id]),
            {"min_price": "200.00", "max_price": "100.00"},
            format="json",
        )
        self.assertEqual(invalid_range.status_code, status.HTTP_400_BAD_REQUEST)

        updated = self.client.patch(
            reverse("admin-category-detail", args=[category_id]),
            {"min_price": "50.00", "is_active": False},
            format="json",
        )
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertEqual(updated.data["min_price"], "50.00")
        self.assertFalse(updated.data["is_active"])

        active_ids = [
            item["id"]
            for item in self.client.get(reverse("service-category-list")).data
        ]
        self.assertNotIn(category_id, active_ids)
        admin_ids = [
            item["id"] for item in self.client.get(reverse("admin-category-list")).data
        ]
        self.assertIn(category_id, admin_ids)


class AdminUsersAndBlockingApiTests(APITestCase):
    def setUp(self):
        cache.clear()
        user_model = get_user_model()
        self.admin_user = user_model.objects.create_user(
            username="admin", email="admin@example.com", password="haslo123"
        )
        self.admin_user.roles.add(Role.objects.get_or_create(code=Role.Code.ADMIN)[0])
        self.client_user = user_model.objects.create_user(
            username="anna", email="anna@example.com", password="haslo123"
        )
        self.contractor = user_model.objects.create_user(
            username="jan", email="jan@example.com", password="haslo123"
        )
        self.contractor.roles.add(
            Role.objects.get_or_create(code=Role.Code.CONTRACTOR)[0]
        )
        self.category = ServiceCategory.objects.get(name="Hydraulika")

    def make_order(self, description):
        return Order.objects.create(
            created_by=self.client_user,
            category=self.category,
            description=description,
            requested_date=date(2027, 1, 15),
            street="Puławska",
            building_number="15",
            postal_code="02-515",
            city="Warszawa",
        )

    def test_admin_grants_and_revokes_roles_with_self_lockout_guard(self):
        self.client.force_authenticate(self.admin_user)
        response = self.client.patch(
            reverse("admin-user-roles", args=[self.client_user.id]),
            {"is_consultant": True, "is_admin": True},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(self.client_user.has_role(Role.Code.CONSULTANT))
        self.assertTrue(self.client_user.has_role(Role.Code.ADMIN))

        revoke = self.client.patch(
            reverse("admin-user-roles", args=[self.client_user.id]),
            {"is_consultant": False, "is_admin": False},
            format="json",
        )
        self.assertEqual(revoke.status_code, status.HTTP_200_OK)
        self.assertFalse(self.client_user.has_role(Role.Code.CONSULTANT))
        self.assertFalse(self.client_user.has_role(Role.Code.ADMIN))

        self_revoke = self.client.patch(
            reverse("admin-user-roles", args=[self.admin_user.id]),
            {"is_admin": False},
            format="json",
        )
        self.assertEqual(self_revoke.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(self.admin_user.has_role(Role.Code.ADMIN))

    def test_blocking_contractor_withdraws_offers_hands_off_orders_and_locks_api(self):
        open_order = self.make_order("Pierwsze zlecenie")
        assigned_order = self.make_order("Drugie zlecenie")
        open_offer = submit_offer(
            order_id=open_order.id,
            contractor=self.contractor,
            price=Decimal("120.00"),
            proposed_date=date(2027, 1, 16),
        )
        accepted_offer = submit_offer(
            order_id=assigned_order.id,
            contractor=self.contractor,
            price=Decimal("180.00"),
            proposed_date=date(2027, 1, 17),
        )
        visit = accept_offer(
            offer_id=accepted_offer.id,
            user=self.client_user,
            payment_method=Order.PaymentMethod.CASH,
        )

        self.client.force_authenticate(self.admin_user)
        self.assertEqual(
            self.client.post(
                reverse("admin-user-block", args=[self.admin_user.id]),
                {"reason": "Test"},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(
                reverse("admin-user-block", args=[self.contractor.id]),
                {"reason": "   "},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        blocked = self.client.post(
            reverse("admin-user-block", args=[self.contractor.id]),
            {"reason": "Naruszenie regulaminu platformy"},
            format="json",
        )
        self.assertEqual(blocked.status_code, status.HTTP_200_OK)
        self.assertTrue(blocked.data["is_blocked"])

        open_offer.refresh_from_db()
        assigned_order.refresh_from_db()
        visit.refresh_from_db()
        self.assertEqual(open_offer.status, Offer.Status.WITHDRAWN)
        self.assertEqual(assigned_order.status, Order.Status.UNDER_CLARIFICATION)
        self.assertEqual(visit.status, Visit.Status.CANCELLED)

        # UC-09: zablokowany użytkownik może się zalogować i pobrać powód w /me/,
        # ale nie ma dostępu do żadnych operacji biznesowych.
        self.client.force_authenticate(None)
        login_res = self.client.post(
            reverse("login"), {"username": "jan", "password": "haslo123"}
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login_res.data['access']}")
        me_res = self.client.get(reverse("me"))
        self.assertEqual(me_res.status_code, status.HTTP_200_OK)
        self.assertTrue(me_res.data["is_blocked"])
        self.assertEqual(
            me_res.data["blocked_reason"], "Naruszenie regulaminu platformy"
        )

        self.assertEqual(
            self.client.get(reverse("open-orders")).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get(reverse("order-list-create")).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        # Trwające zlecenie (UNDER_CLARIFICATION) nadal blokuje usunięcie konta
        self.assertEqual(
            self.client.delete(
                reverse("me"), {"password": "haslo123"}, format="json"
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.client.credentials()

        # Konsultant nie może zlecić poprawki zablokowanemu wykonawcy, ale może zamknąć sprawę
        consultant = get_user_model().objects.create_user(
            username="kons", email="kons@example.com", password="haslo123"
        )
        consultant.roles.add(Role.objects.get_or_create(code=Role.Code.CONSULTANT)[0])
        self.client.force_authenticate(consultant)
        resolve_url = reverse("consultant-order-resolve", args=[assigned_order.id])
        self.assertEqual(
            self.client.post(
                resolve_url,
                {
                    "decision": "REWORK",
                    "note": "Poprawka",
                    "rework_date": "2027-01-20",
                },
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(
                resolve_url,
                {"decision": "CLOSED", "note": "Zamknięto po blokadzie wykonawcy"},
                format="json",
            ).status_code,
            status.HTTP_200_OK,
        )

        # Odblokowanie przywraca dostęp
        self.client.force_authenticate(self.admin_user)
        unblocked = self.client.post(
            reverse("admin-user-unblock", args=[self.contractor.id])
        )
        self.assertEqual(unblocked.status_code, status.HTTP_200_OK)
        self.assertFalse(unblocked.data["is_blocked"])

        self.contractor.refresh_from_db()
        self.client.force_authenticate(self.contractor)
        self.assertEqual(
            self.client.get(reverse("open-orders")).status_code, status.HTTP_200_OK
        )

    def test_blocking_client_cancels_open_orders_and_allows_account_deletion(self):
        order = self.make_order("Zlecenie zablokowanego klienta")
        offer = submit_offer(
            order_id=order.id,
            contractor=self.contractor,
            price=Decimal("100.00"),
            proposed_date=date(2027, 1, 16),
        )
        second_order = self.make_order("Drugie otwarte zlecenie")

        self.client.force_authenticate(self.admin_user)
        blocked = self.client.post(
            reverse("admin-user-block", args=[self.client_user.id]),
            {"reason": "Fałszywe zgłoszenia"},
            format="json",
        )
        self.assertEqual(blocked.status_code, status.HTTP_200_OK)

        order.refresh_from_db()
        second_order.refresh_from_db()
        offer.refresh_from_db()
        self.assertEqual(order.status, Order.Status.CANCELLED)
        self.assertEqual(second_order.status, Order.Status.CANCELLED)
        self.assertEqual(offer.status, Offer.Status.REJECTED)

        self.client.force_authenticate(self.contractor)
        self.assertEqual(self.client.get(reverse("open-orders")).data, [])

        # Zablokowany użytkownik bez aktywnych zleceń może wycofać zgodę RODO i usunąć konto
        self.client_user.refresh_from_db()
        self.client.force_authenticate(self.client_user)
        deleted = self.client.delete(
            reverse("me"), {"password": "haslo123"}, format="json"
        )
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        self.client_user.refresh_from_db()
        self.assertFalse(self.client_user.is_active)
        self.assertFalse(self.client_user.is_blocked)
        self.assertEqual(self.client_user.blocked_reason, "")
