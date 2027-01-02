from django.urls import path

from .views import AdminPlatformSettingsView

urlpatterns = [
    path("settings/", AdminPlatformSettingsView.as_view(), name="admin-settings"),
]
