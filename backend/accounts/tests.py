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

    def test_get_contractor_profile_returns_only_own_profile(self):
        from orders.models import ServiceCategory

        profile = self.make_contractor()
        category = ServiceCategory.objects.get(name="Hydraulika")
        profile.service_categories.set([category])
        other = get_user_model().objects.create_user(
            username="other", email="other@example.com"
        )
        ContractorProfile.objects.create(user=other, city="Kraków")
        response = self.client.get(
            reverse("contractor-profile-update"), {"user": other.pk}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["id"], profile.pk)
        self.assertEqual(response.data["user"], self.user.pk)
        self.assertEqual(response.data["city"], "Warszawa")
        self.assertEqual(response.data["service_categories"], [category.pk])

    def test_get_contractor_profile_requires_role_and_authentication(self):
        response = self.client.get(reverse("contractor-profile-update"))
        self.assertEqual(response.status_code, 403)
        self.client.force_authenticate(user=None)
        response = self.client.get(reverse("contractor-profile-update"))
        self.assertEqual(response.status_code, 401)

    def test_get_contractor_profile_returns_404_when_missing(self):
        role, _ = Role.objects.get_or_create(code=Role.Code.CONTRACTOR)
        self.user.roles.add(role)
        response = self.client.get(reverse("contractor-profile-update"))
        self.assertEqual(response.status_code, 404)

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

    def test_profile_categories_reject_empty_inactive_and_unknown_ids(self):
        from orders.models import ServiceCategory

        profile = self.make_contractor()
        category = ServiceCategory.objects.get(name="Hydraulika")
        profile.service_categories.set([category])
        inactive = ServiceCategory.objects.create(name="Nieaktywna", is_active=False)
        for categories in [[], [inactive.pk], [99999999]]:
            with self.subTest(categories=categories):
                response = self.client.patch(
                    reverse("contractor-profile-update"),
                    {"service_categories": categories},
                    format="json",
                )
                self.assertEqual(response.status_code, 400)
                self.assertIn("service_categories", response.data)
                self.assertEqual(list(profile.service_categories.all()), [category])

    def test_profile_categories_can_be_updated_or_omitted(self):
        from orders.models import ServiceCategory

        profile = self.make_contractor()
        category = ServiceCategory.objects.get(name="Hydraulika")
        response = self.client.patch(
            reverse("contractor-profile-update"),
            {"service_categories": [category.pk]},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(list(profile.service_categories.all()), [category])
        response = self.client.patch(
            reverse("contractor-profile-update"), {"city": "Gdańsk"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(list(profile.service_categories.all()), [category])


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
