from django.urls import path

from .views import (
    AdminBlockUserView,
    AdminPlatformSettingsView,
    AdminUnblockUserView,
    AdminUserListView,
    AdminUserRolesView,
)

urlpatterns = [
    path("settings/", AdminPlatformSettingsView.as_view(), name="admin-settings"),
    path("users/", AdminUserListView.as_view(), name="admin-user-list"),
    path(
        "users/<int:pk>/roles/",
        AdminUserRolesView.as_view(),
        name="admin-user-roles",
    ),
    path(
        "users/<int:pk>/block/",
        AdminBlockUserView.as_view(),
        name="admin-user-block",
    ),
    path(
        "users/<int:pk>/unblock/",
        AdminUnblockUserView.as_view(),
        name="admin-user-unblock",
    ),
]
