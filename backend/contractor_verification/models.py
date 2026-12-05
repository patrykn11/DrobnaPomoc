from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q


class VerificationQuestion(models.Model):
    text = models.CharField(max_length=500)
    is_required = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)
    order = models.PositiveIntegerField(default=0)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_verification_questions",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["order", "id"]

    def __str__(self):
        return self.text


class Status(models.TextChoices):
    PENDING = "PENDING", "Oczekuje na weryfikację"
    APPROVED = "APPROVED", "Zaakceptowane"
    REJECTED = "REJECTED", "Odrzucone"
    REVOKED = "REVOKED", "Zatwierdzenie cofnięte"


class ContractorApplication(models.Model):
    Status = Status

    contractor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="contractor_applications",
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PENDING, db_index=True
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_contractor_applications",
    )
    city = models.CharField(max_length=100)
    service_radius_km = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    description = models.TextField()
    review_note = models.TextField(blank=True)
    submitted_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    revoked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="revoked_contractor_applications",
    )
    revocation_note = models.TextField(blank=True)
    service_categories = models.ManyToManyField(
        "orders.ServiceCategory", related_name="contractor_profiles", blank=True
    )

    class Meta:
        ordering = ["-submitted_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["contractor"],
                condition=Q(status=Status.PENDING),
                name="one_pending_application_per_contractor",
            )
        ]

    def __str__(self):
        return f"Zgłoszenie {self.contractor} ({self.get_status_display()})"


class VerificationAnswer(models.Model):
    application = models.ForeignKey(
        ContractorApplication, on_delete=models.CASCADE, related_name="answers"
    )
    question = models.ForeignKey(
        VerificationQuestion, on_delete=models.PROTECT, related_name="answers"
    )
    question_text = models.CharField(max_length=500)
    answer = models.TextField()

    class Meta:
        ordering = ["question__order", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["application", "question"],
                name="unique_answer_per_application_question",
            )
        ]

    def __str__(self):
        return f"Odpowiedź na: {self.question_text}"
