from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.contrib.auth.models import UserManager as DjangoUserManager
from django.core.validators import (
    MaxValueValidator,
    MinValueValidator,
    RegexValidator,
)
from django.db import models, transaction


class Role(models.Model):
    class Code(models.TextChoices):
        CLIENT = "client", "Zleceniodawca"
        CONTRACTOR = "contractor", "Wykonawca"
        CONSULTANT = "consultant", "Konsultant"
        ADMIN = "admin", "Administrator"

    code = models.CharField(max_length=20, choices=Code.choices, unique=True)

    def __str__(self):
        return self.get_code_display()


class UserManager(DjangoUserManager):
    def _create_user(self, username, email, password, **extra_fields):
        with transaction.atomic(using=self.db):
            user = super()._create_user(username, email, password, **extra_fields)
            client_role, _ = Role.objects.db_manager(self.db).get_or_create(
                code=Role.Code.CLIENT
            )
            user.roles.add(client_role)
        return user


class User(AbstractUser):
    email = models.EmailField(unique=True)
    phone_number = models.CharField(
        max_length=20,
        blank=True,
        validators=[
            RegexValidator(
                regex=r"^\+?[0-9]{9,15}$",
                message="Podaj prawidłowy numer telefonu zawierający od 9 do 15 cyfr.",
            )
        ],
    )
    roles = models.ManyToManyField(Role, related_name="users", blank=True)
    is_blocked = models.BooleanField(default=False, verbose_name="Zablokowany")
    blocked_reason = models.TextField(
        blank=True, default="", verbose_name="Powód blokady"
    )
    blocked_at = models.DateTimeField(
        null=True, blank=True, default=None, verbose_name="Data blokady"
    )
    blocked_by = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        default=None,
        on_delete=models.SET_NULL,
        related_name="blocked_users",
        verbose_name="Zablokował",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = UserManager()

    class Meta:
        verbose_name = "Użytkownik"
        verbose_name_plural = "Użytkownicy"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(is_blocked=False) | ~models.Q(blocked_reason=""),
                name="user_blocked_requires_reason",
            ),
        ]

    def has_role(self, role_code):
        return self.roles.filter(code=role_code).exists()

    def __str__(self):
        return self.get_full_name() or self.username


class ContractorProfile(models.Model):
    user = models.OneToOneField(
        User, on_delete=models.CASCADE, related_name="contractor_profile"
    )
    description = models.TextField(blank=True)
    city = models.CharField(max_length=100, blank=True, db_index=True)
    service_radius_km = models.PositiveIntegerField(
        null=True, blank=True, validators=[MinValueValidator(1)]
    )

    def __str__(self):
        return f"Profil wykonawcy: {self.user}"


class PlatformSettings(models.Model):
    """Globalne ustawienia systemu edytowane przez administratora (singleton, pk=1)."""

    commission_rate = models.DecimalField(
        max_digits=5,
        decimal_places=4,
        default=Decimal("0.1000"),
        validators=[
            MinValueValidator(Decimal("0.0001")),
            MaxValueValidator(Decimal("0.9900")),
        ],
        verbose_name="Stawka prowizji",
    )
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Zaktualizowano")

    class Meta:
        verbose_name = "Ustawienia platformy"
        verbose_name_plural = "Ustawienia platformy"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(pk=1),
                name="platform_settings_singleton",
            ),
            models.CheckConstraint(
                condition=models.Q(
                    commission_rate__gte=Decimal("0.0001"),
                    commission_rate__lte=Decimal("0.9900"),
                ),
                name="platform_settings_commission_rate_range",
            ),
        ]

    @classmethod
    def load(cls):
        obj, _ = cls.objects.get_or_create(
            pk=1,
            defaults={"commission_rate": settings.COMMISSION_RATE},
        )
        return obj

    @classmethod
    def get_commission_rate(cls):
        rate = (
            cls.objects.filter(pk=1).values_list("commission_rate", flat=True).first()
        )
        return rate if rate is not None else settings.COMMISSION_RATE

    def __str__(self):
        percent = (self.commission_rate * Decimal("100")).quantize(Decimal("0.01"))
        return f"Ustawienia platformy (prowizja {percent}%)"
