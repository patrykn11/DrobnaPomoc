from django.urls import path

from .views import (
    ChangePasswordView,
    ContractorProfileUpdateView,
    LoginView,
    LogoutView,
    RegisterView,
    UserProfileView,
    UserUpdateView,
)

urlpatterns = [
    path("register/", RegisterView.as_view(), name="register"),
    path("login/", LoginView.as_view(), name="login"),
    path("logout/", LogoutView.as_view(), name="logout"),
    path("me/", UserProfileView.as_view(), name="me"),
    path("me/update/", UserUpdateView.as_view(), name="user-update"),
    path(
        "me/contractor-profile/",
        ContractorProfileUpdateView.as_view(),
        name="contractor-profile-update",
    ),
    path("change-password/", ChangePasswordView.as_view(), name="change-password"),
]
