from decimal import Decimal

from django.conf import settings
from django.core.validators import MinValueValidator, RegexValidator
from django.db import models

from accounts.models import Role


class ServiceCategory(models.Model):
    name = models.CharField(
        max_length=100,
        unique=True,
        verbose_name="Nazwa",
    )
    min_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        verbose_name="Cena minimalna (zł)",
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    max_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        verbose_name="Cena maksymalna (zł)",
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    is_active = models.BooleanField(
        default=True,
        verbose_name="Aktywna",
    )

    class Meta:
        verbose_name = "Kategoria usługi"
        verbose_name_plural = "Kategorie usług"
        ordering = ["name"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(min_price__isnull=True) | models.Q(min_price__gte=0),
                name="service_category_min_price_non_negative",
            ),
            models.CheckConstraint(
                condition=models.Q(max_price__isnull=True) | models.Q(max_price__gte=0),
                name="service_category_max_price_non_negative",
            ),
            models.CheckConstraint(
                condition=models.Q(max_price__isnull=True)
                | models.Q(min_price__isnull=True)
                | models.Q(max_price__gte=models.F("min_price")),
                name="service_category_max_price_gte_min_price",
            ),
        ]

    def __str__(self) -> str:
        return self.name


class Order(models.Model):
    class Status(models.TextChoices):
        AWAITING_OFFERS = "AWAITING_OFFERS", "Oczekuje na oferty"
        AWAITING_CONTRACTOR = "AWAITING_CONTRACTOR", "Oczekuje na wykonawcę"
        ASSIGNED = "ASSIGNED", "Przypisane"
        IN_PROGRESS = "IN_PROGRESS", "W trakcie realizacji"
        AWAITING_ACCEPTANCE = "AWAITING_ACCEPTANCE", "Oczekuje na akceptację"
        UNDER_CLARIFICATION = "UNDER_CLARIFICATION", "Do wyjaśnienia"
        COMPLAINT = "COMPLAINT", "Reklamacja"
        COMPLETED = "COMPLETED", "Zakończone"
        CANCELLED = "CANCELLED", "Anulowane"

    # Zlecenie telefoniczne startuje jako "Oczekuje na wykonawcę" - konsultant szuka
    # wykonawcy, więc też przyjmuje oferty, tak jak zlecenie z aplikacji
    OFFERABLE_STATUSES = (Status.AWAITING_OFFERS, Status.AWAITING_CONTRACTOR)

    class Channel(models.TextChoices):
        WEB = "WEB", "Aplikacja"
        PHONE = "PHONE", "Telefon"

    class PaymentMethod(models.TextChoices):
        ONLINE = "ONLINE", "Płatność online"
        CASH = "CASH", "Gotówka"

    class TimeOfDay(models.TextChoices):
        MORNING = "MORNING", "Rano"
        AFTERNOON = "AFTERNOON", "Popołudnie"
        EVENING = "EVENING", "Wieczór"

    # TODO: przy usuwaniu konta (WU-03/RODO) anonimizować użytkownika zamiast fizycznego DELETE
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_orders",
        verbose_name="Zleceniodawca",
    )
    category = models.ForeignKey(
        ServiceCategory,
        on_delete=models.PROTECT,
        related_name="orders",
        verbose_name="Kategoria",
    )
    description = models.TextField(verbose_name="Opis")
    requested_date = models.DateField(
        null=True,
        blank=True,
        default=None,
        verbose_name="Preferowany termin",
    )
    is_flexible_date = models.BooleanField(
        default=False,
        verbose_name="Termin elastyczny",
    )
    preferred_time_of_day = models.CharField(
        max_length=15,
        choices=TimeOfDay.choices,
        blank=True,
        default="",
        verbose_name="Preferowana pora dnia",
    )
    # Przed akceptacją oferty wykonawca widzi jedynie pole city (ukrywanie w serializerach)
    street = models.CharField(max_length=150, verbose_name="Ulica")
    building_number = models.CharField(max_length=10, verbose_name="Numer budynku")
    apartment_number = models.CharField(
        max_length=10,
        blank=True,
        default="",
        verbose_name="Numer lokalu",
    )
    postal_code = models.CharField(
        max_length=6,
        validators=[RegexValidator(r"^\d{2}-\d{3}$")],
        verbose_name="Kod pocztowy",
    )
    city = models.CharField(max_length=100, verbose_name="Miasto")
    photo = models.ImageField(
        upload_to="orders/photos/%Y/%m/",
        blank=True,
        verbose_name="Zdjęcie",
    )
    channel = models.CharField(
        max_length=10,
        choices=Channel.choices,
        default=Channel.WEB,
        verbose_name="Kanał",
    )
    recipient_name = models.CharField(
        max_length=150,
        blank=True,
        default="",
        verbose_name="Imię i nazwisko odbiorcy",
    )
    recipient_phone = models.CharField(
        max_length=20,
        blank=True,
        default="",
        verbose_name="Telefon odbiorcy",
    )
    recipient_consent = models.BooleanField(
        default=False,
        verbose_name="Zgoda odbiorcy",
    )
    quoted_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(Decimal("0.01"))],
        verbose_name="Cena ustalona telefonicznie (zł)",
    )
    payment_method = models.CharField(
        max_length=10,
        choices=PaymentMethod.choices,
        null=True,
        blank=True,
        default=None,
        verbose_name="Metoda płatności",
    )
    # TODO: przy usuwaniu konta (WU-03/RODO) anonimizować użytkownika zamiast fizycznego DELETE
    contractor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        default=None,
        related_name="assigned_orders",
        verbose_name="Wykonawca",
    )
    status = models.CharField(
        max_length=30,
        choices=Status.choices,
        default=Status.AWAITING_OFFERS,
        db_index=True,
        verbose_name="Status",
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Utworzono")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="Zaktualizowano")

    class Meta:
        verbose_name = "Zlecenie"
        verbose_name_plural = "Zlecenia"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=(models.Q(recipient_name="") & models.Q(recipient_phone=""))
                | models.Q(recipient_consent=True),
                name="order_recipient_consent_required",
            ),
            models.CheckConstraint(
                condition=models.Q(requested_date__isnull=False)
                | models.Q(is_flexible_date=True),
                name="order_date_required_unless_flexible",
            ),
        ]
        indexes = [
            models.Index(
                fields=["status", "category"], name="order_status_category_idx"
            ),
        ]

    def __str__(self) -> str:
        return (
            f"Zlecenie #{self.pk} - {self.category.name} ({self.get_status_display()})"
        )

    # Kto prowadzi zlecenie po stronie zleceniodawcy: autor zlecenia z aplikacji,
    # a zlecenie telefoniczne - każdy konsultant (UC-05, WU-27)
    def is_managed_by(self, user) -> bool:
        if self.channel == self.Channel.PHONE:
            return user.has_role(Role.Code.CONSULTANT)
        return self.created_by_id == user.id

    @classmethod
    def managed_by_q(cls, user, prefix=""):
        """Warunek z is_managed_by do querysetów, np. prefix="offer__order__"."""
        condition = models.Q(
            **{f"{prefix}channel": cls.Channel.WEB, f"{prefix}created_by": user}
        )
        if user.has_role(Role.Code.CONSULTANT):
            condition |= models.Q(**{f"{prefix}channel": cls.Channel.PHONE})
        return condition


class ContactAttempt(models.Model):
    """Próba kontaktu konsultanta, gdy zleceniodawca nie odpowiada na P1/P2 (WU-30)."""

    class Outcome(models.TextChoices):
        NO_ANSWER = "NO_ANSWER", "Nie odebrał"
        REACHED = "REACHED", "Rozmowa - zleceniodawca odpowie w aplikacji"
        OTHER = "OTHER", "Inne"

    order = models.ForeignKey(
        Order,
        on_delete=models.CASCADE,
        related_name="contact_attempts",
        verbose_name="Zlecenie",
    )
    consultant = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="+",
        verbose_name="Konsultant",
    )
    outcome = models.CharField(max_length=20, choices=Outcome, verbose_name="Wynik")
    note = models.TextField(verbose_name="Notatka")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Utworzono")

    class Meta:
        verbose_name = "Próba kontaktu"
        verbose_name_plural = "Próby kontaktu"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.get_outcome_display()} - zlecenie #{self.order_id}"


class SavedRecipient(models.Model):
    """Odbiorca zapisany przez zleceniodawcę zdalnego do kolejnych zleceń (WU-16).

    Zgody odbiorcy nie zapisujemy - przy każdym zleceniu trzeba ją potwierdzić (WU-13).
    """

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="saved_recipients",
        verbose_name="Właściciel",
    )
    name = models.CharField(max_length=150, verbose_name="Imię i nazwisko")
    phone = models.CharField(
        max_length=20,
        validators=[RegexValidator(r"^\+?[0-9]{9,15}$")],
        verbose_name="Telefon",
    )
    street = models.CharField(max_length=150, verbose_name="Ulica")
    building_number = models.CharField(max_length=10, verbose_name="Numer budynku")
    apartment_number = models.CharField(
        max_length=10, blank=True, default="", verbose_name="Numer lokalu"
    )
    postal_code = models.CharField(
        max_length=6,
        validators=[RegexValidator(r"^\d{2}-\d{3}$")],
        verbose_name="Kod pocztowy",
    )
    city = models.CharField(max_length=100, verbose_name="Miasto")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Utworzono")

    class Meta:
        verbose_name = "Zapisany odbiorca"
        verbose_name_plural = "Zapisani odbiorcy"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["owner", "name", "phone"], name="unique_saved_recipient"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.city})"
