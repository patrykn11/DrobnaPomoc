from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import ContractorProfile, PlatformSettings, User


@admin.register(User)
class CustomUserAdmin(UserAdmin):
    list_display = (
        "username",
        "email",
        "phone_number",
        "first_name",
        "last_name",
        "roles_display",
        "is_blocked",
        "is_staff",
    )
    list_filter = ("roles", "is_blocked", "is_staff", "is_active")
    search_fields = (
        "username",
        "email",
        "phone_number",
        "first_name",
        "last_name",
    )

    fieldsets = UserAdmin.fieldsets + (
        ("Role aplikacji", {"fields": ("roles", "phone_number")}),
        (
            "Blokada konta",
            {"fields": ("is_blocked", "blocked_reason", "blocked_at", "blocked_by")},
        ),
        ("Daty profilu", {"fields": ("created_at", "updated_at")}),
    )
    readonly_fields = UserAdmin.readonly_fields + ("created_at", "updated_at")

    add_fieldsets = UserAdmin.add_fieldsets + (
        (
            "Dane użytkownika",
            {
                "fields": (
                    "email",
                    "phone_number",
                    "first_name",
                    "last_name",
                    "roles",
                )
            },
        ),
    )

    @admin.display(description="Role")
    def roles_display(self, user):
        return ", ".join(user.roles.values_list("code", flat=True))


@admin.register(ContractorProfile)
class ContractorProfileAdmin(admin.ModelAdmin):
    list_display = ("user", "city", "service_radius_km")
    search_fields = ("user__username", "user__email", "city")


@admin.register(PlatformSettings)
class PlatformSettingsAdmin(admin.ModelAdmin):
    list_display = ("commission_rate", "updated_at")

    def has_add_permission(self, request):
        return not PlatformSettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False
