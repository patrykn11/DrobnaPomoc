import secrets
from decimal import Decimal

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator, RegexValidator
from django.db import models


def generate_visit_code() -> str:
    return f"{secrets.randbelow(10000):04d}"


class Offer(models.Model):
    class Status(models.TextChoices):
        SUBMITTED = "SUBMITTED", "Złożona"
        WITHDRAWN = "WITHDRAWN", "Wycofana"
        REJECTED = "REJECTED", "Odrzucona"
        ACCEPTED = "ACCEPTED", "Zaakceptowana"

    order = models.ForeignKey(
        "orders.Order",
        on_delete=models.PROTECT,
        related_name="offers",
        verbose_name="Zlecenie",
    )
    # TODO: ContractorProfile (feat/contractor-verification)
    # TODO: przy usuwaniu konta (WU-03/RODO) anonimizować użytkownika zamiast fizycznego DELETE
    contractor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="offers",
        verbose_name="Wykonawca",
    )
    price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
        verbose_name="Cena (zł)",
    )
    proposed_date = models.DateField(verbose_name="Proponowany termin")
    comment = models.TextField(
        blank=True,
        default="",
        verbose_name="Komentarz",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.SUBMITTED,
        verbose_name="Status",
    )
    # Stawka prowizji obowiązująca w chwili akceptacji oferty - późniejsza zmiana
    # ustawień przez administratora nie rozjeżdża rozliczeń trwającego zlecenia.
    commission_rate = models.DecimalField(
        max_digits=5,
        decimal_places=4,
        null=True,
        blank=True,
        default=None,
        validators=[
            MinValueValidator(Decimal("0.0001")),
            MaxValueValidator(Decimal("0.9900")),
        ],
        verbose_name="Stawka prowizji",
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Utworzono")

    class Meta:
        verbose_name = "Oferta"
        verbose_name_plural = "Oferty"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(price__gt=0),
                name="check_offer_price_positive",
            ),
            models.UniqueConstraint(
                fields=["order"],
                condition=models.Q(status="ACCEPTED"),
                name="unique_accepted_offer_per_order",
            ),
            models.UniqueConstraint(
                fields=["order", "contractor"],
                condition=~models.Q(status="WITHDRAWN"),
                name="unique_active_offer_per_contractor",
            ),
        ]

    def __str__(self) -> str:
        return f"Oferta #{self.pk} do zlecenia #{self.order_id} ({self.price} zł)"


class Visit(models.Model):
    class Status(models.TextChoices):
        SCHEDULED = "SCHEDULED", "Zaplanowana"
        IN_PROGRESS = "IN_PROGRESS", "W trakcie"
        COMPLETED = "COMPLETED", "Zakończona"
        CANCELLED = "CANCELLED", "Anulowana"

    class Resolution(models.TextChoices):
        CLOSED = "CLOSED", "Zlecenie zamknięte"
        REWORK = "REWORK", "Zlecono poprawkę"
        PARTIAL = "PARTIAL", "Wykonano częściowo"

    class CancelKind(models.TextChoices):
        NO_SHOW = "NO_SHOW", "Wykonawca nie przyszedł"
        CANNOT_BE_DONE = "CANNOT_BE_DONE", "Pracy nie dało się wykonać"

    offer = models.ForeignKey(
        Offer,
        on_delete=models.PROTECT,
        related_name="visits",
        verbose_name="Oferta",
    )
    scheduled_date = models.DateField(verbose_name="Zaplanowana data")
    code = models.CharField(
        max_length=4,
        default=generate_visit_code,
        editable=False,
        validators=[RegexValidator(r"^\d{4}$")],
        verbose_name="Kod wizyty",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.SCHEDULED,
        verbose_name="Status",
    )
    started_at = models.DateTimeField(
        null=True,
        blank=True,
        default=None,
        verbose_name="Rozpoczęto",
    )
    finished_at = models.DateTimeField(
        null=True,
        blank=True,
        default=None,
        verbose_name="Zakończono",
    )
    cancel_reason = models.TextField(
        blank=True,
        default="",
        verbose_name="Powód anulowania",
    )
    # SC-01 (nieobecność wykonawcy) albo SC-02 (pracy nie dało się wykonać)
    cancel_kind = models.CharField(
        max_length=20,
        choices=CancelKind.choices,
        blank=True,
        default="",
        verbose_name="Rodzaj anulowania",
    )
    # P1: czy praca została wykonana, P2: czy wykonano ją prawidłowo.
    # None = brak odpowiedzi, co nigdy nie oznacza akceptacji.
    p1_answer = models.BooleanField(
        null=True, blank=True, default=None, verbose_name="P1: praca wykonana"
    )
    p1_answered_at = models.DateTimeField(
        null=True, blank=True, default=None, verbose_name="Odpowiedź P1"
    )
    p2_answer = models.BooleanField(
        null=True, blank=True, default=None, verbose_name="P2: praca wykonana dobrze"
    )
    p2_answered_at = models.DateTimeField(
        null=True, blank=True, default=None, verbose_name="Odpowiedź P2"
    )
    complaint_description = models.TextField(
        blank=True,
        default="",
        verbose_name="Opis reklamacji",
    )
    complaint_photo = models.ImageField(
        upload_to="visits/complaints/%Y/%m/",
        blank=True,
        verbose_name="Zdjęcie do reklamacji",
    )
    # Decyzja konsultanta po P1 = Nie lub P2 = Nie (WU-29): zamknięcie albo poprawka
    resolution = models.CharField(
        max_length=20,
        choices=Resolution.choices,
        blank=True,
        default="",
        verbose_name="Rozstrzygnięcie",
    )
    resolution_note = models.TextField(
        blank=True, default="", verbose_name="Uzasadnienie rozstrzygnięcia"
    )
    # SC-03: kwota uzgodniona przy pracy wykonanej częściowo
    agreed_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        default=None,
        validators=[MinValueValidator(Decimal("0.01"))],
        verbose_name="Uzgodniona kwota (zł)",
    )
    resolved_at = models.DateTimeField(
        null=True, blank=True, default=None, verbose_name="Rozstrzygnięto"
    )
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
        verbose_name="Rozstrzygnął",
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Utworzono")

    class Meta:
        verbose_name = "Wizyta"
        verbose_name_plural = "Wizyty"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(code__regex=r"^\d{4}$"),
                name="check_visit_code_4_digits",
            ),
            models.CheckConstraint(
                condition=~models.Q(status="CANCELLED") | ~models.Q(cancel_reason=""),
                name="check_cancel_reason_when_cancelled",
            ),
            models.CheckConstraint(
                condition=models.Q(started_at__isnull=True)
                | models.Q(finished_at__isnull=True)
                | models.Q(finished_at__gte=models.F("started_at")),
                name="check_visit_finished_at_gte_started_at",
            ),
            models.UniqueConstraint(
                fields=["offer"],
                # Jedna otwarta wizyta na ofertę; po poprawce (REWORK) dochodzi nowa
                condition=~models.Q(status__in=["CANCELLED", "COMPLETED"]),
                name="unique_active_visit_per_offer",
            ),
            models.CheckConstraint(
                condition=models.Q(p1_answer__isnull=True, p1_answered_at__isnull=True)
                | models.Q(p1_answer__isnull=False, p1_answered_at__isnull=False),
                name="check_visit_p1_answer_has_timestamp",
            ),
            models.CheckConstraint(
                condition=models.Q(p2_answer__isnull=True, p2_answered_at__isnull=True)
                | models.Q(p2_answer__isnull=False, p2_answered_at__isnull=False),
                name="check_visit_p2_answer_has_timestamp",
            ),
            # P2 ma sens tylko wtedy, gdy zleceniodawca potwierdził wykonanie (P1)
            models.CheckConstraint(
                condition=models.Q(p2_answer__isnull=True) | models.Q(p1_answer=True),
                name="check_visit_p2_requires_p1_yes",
            ),
            models.CheckConstraint(
                condition=models.Q(resolution="", resolved_at__isnull=True)
                | (~models.Q(resolution="") & models.Q(resolved_at__isnull=False)),
                name="check_visit_resolution_has_timestamp",
            ),
        ]

    def __str__(self) -> str:
        return f"Wizyta #{self.pk} do oferty #{self.offer_id} ({self.get_status_display()})"


class Review(models.Model):
    visit = models.OneToOneField(
        Visit,
        on_delete=models.CASCADE,
        related_name="review",
        verbose_name="Wizyta",
    )
    rating = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(5)],
        verbose_name="Ocena (1–5)",
    )
    comment = models.TextField(
        blank=True,
        default="",
        verbose_name="Komentarz",
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Utworzono")

    class Meta:
        verbose_name = "Ocena"
        verbose_name_plural = "Oceny"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(rating__gte=1, rating__lte=5),
                name="check_review_rating_1_to_5",
            ),
        ]

    def __str__(self) -> str:
        return f"Ocena {self.rating}/5 do wizyty #{self.visit_id}"


class Payment(models.Model):
    """Symulowana operacja finansowa przy zaakceptowanej ofercie (WF-13, WS-06).

    Bez prawdziwych przelewów - rejestr pokazuje, co i kiedy zostałoby rozliczone.
    """

    class Kind(models.TextChoices):
        CLIENT_HOLD = "CLIENT_HOLD", "Środki zleceniodawcy zablokowane"
        COMMISSION = "COMMISSION", "Prowizja platformy naliczona"
        PAYOUT = "PAYOUT", "Wypłata dla wykonawcy"
        REFUND = "REFUND", "Zwrot dla zleceniodawcy"
        CASH_COMMISSION = "CASH_COMMISSION", "Prowizja wpłacona przez wykonawcę"
        COMMISSION_REFUND = "COMMISSION_REFUND", "Zwrot prowizji dla wykonawcy"
        ADJUSTMENT = "ADJUSTMENT", "Korekta rozliczenia (obniżka ceny)"

    offer = models.ForeignKey(
        Offer,
        on_delete=models.PROTECT,
        related_name="payments",
        verbose_name="Oferta",
    )
    kind = models.CharField(max_length=20, choices=Kind, verbose_name="Rodzaj")
    amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
        verbose_name="Kwota",
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Utworzono")

    class Meta:
        verbose_name = "Rozliczenie"
        verbose_name_plural = "Rozliczenia"
        ordering = ["created_at"]
        constraints = [
            # Każda operacja najwyżej raz na ofertę - np. jedna wypłata mimo poprawki
            models.UniqueConstraint(
                fields=["offer", "kind"], name="unique_payment_kind_per_offer"
            ),
            models.CheckConstraint(
                condition=models.Q(amount__gt=0), name="check_payment_amount_positive"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.get_kind_display()} {self.amount} zł (oferta #{self.offer_id})"
