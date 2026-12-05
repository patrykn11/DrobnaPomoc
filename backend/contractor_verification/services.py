from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from accounts.models import ContractorProfile, Role, User

from .models import ContractorApplication, VerificationAnswer


def _lock_contractor(contractor_id):
    return User.objects.select_for_update().get(pk=contractor_id)


def _check_consultant(consultant, contractor_id):
    if not consultant.has_role(Role.Code.CONSULTANT):
        raise PermissionDenied("Ta funkcja jest dostępna tylko dla konsultantów.")
    if consultant.pk == contractor_id:
        raise PermissionDenied("Nie możesz rozpatrywać własnego zgłoszenia.")


@transaction.atomic
def submit_application(
    *, contractor, answers, city, service_radius_km, description, service_categories
):
    _lock_contractor(contractor.pk)
    applications = ContractorApplication.objects.filter(contractor=contractor)
    if applications.filter(status=ContractorApplication.Status.APPROVED).exists():
        raise ValidationError("Twój profil wykonawcy został już zaakceptowany.")
    if applications.filter(status=ContractorApplication.Status.PENDING).exists():
        raise ValidationError("Masz już zgłoszenie oczekujące na weryfikację.")
    application = ContractorApplication.objects.create(
        contractor=contractor,
        city=city,
        service_radius_km=service_radius_km,
        description=description,
    )
    application.service_categories.set(service_categories)
    VerificationAnswer.objects.bulk_create(
        [
            VerificationAnswer(
                application=application,
                question=item["question"],
                question_text=item["question"].text,
                answer=item["answer"],
            )
            for item in answers
        ]
    )
    return application


@transaction.atomic
def review_application(*, application, consultant, status, review_note=""):
    _check_consultant(consultant, application.contractor_id)
    _lock_contractor(application.contractor_id)
    application = ContractorApplication.objects.select_for_update().get(
        pk=application.pk
    )
    statuses = ContractorApplication.Status
    if status not in (statuses.APPROVED, statuses.REJECTED):
        raise ValidationError({"status": "Wybierz decyzję APPROVED albo REJECTED."})
    if application.status == statuses.REVOKED:
        if status != statuses.APPROVED:
            raise ValidationError(
                "Cofnięte zgłoszenie można jedynie ponownie zaakceptować."
            )
        if (
            ContractorApplication.objects.filter(
                contractor_id=application.contractor_id,
                status__in=[statuses.PENDING, statuses.APPROVED],
            )
            .exclude(pk=application.pk)
            .exists()
        ):
            raise ValidationError(
                "Użytkownik ma inne aktywne zgłoszenie. Rozpatrz je zamiast przywracać stare."
            )
    elif application.status != statuses.PENDING:
        raise ValidationError("To zgłoszenie zostało już rozpatrzone.")
    application.status = status
    application.review_note = review_note
    application.reviewed_by = consultant
    application.reviewed_at = timezone.now()
    update_fields = ["status", "review_note", "reviewed_by", "reviewed_at"]
    if status == statuses.APPROVED:
        application.revoked_at = None
        application.revoked_by = None
        application.revocation_note = ""
        update_fields.extend(["revoked_at", "revoked_by", "revocation_note"])
    application.save(update_fields=update_fields)
    if status == statuses.APPROVED:
        profile, _ = ContractorProfile.objects.update_or_create(
            user_id=application.contractor_id,
            defaults={
                "city": application.city,
                "service_radius_km": application.service_radius_km,
                "description": application.description,
            },
        )
        profile.service_categories.set(application.service_categories.all())
        application.contractor.roles.add(
            Role.objects.get_or_create(code=Role.Code.CONTRACTOR)[0]
        )
    return application


@transaction.atomic
def revoke_application(*, application, consultant, revocation_note):
    _check_consultant(consultant, application.contractor_id)
    _lock_contractor(application.contractor_id)
    application = ContractorApplication.objects.select_for_update().get(
        pk=application.pk
    )
    if application.status != ContractorApplication.Status.APPROVED:
        raise ValidationError("Można cofnąć tylko zatwierdzone zgłoszenie.")
    application.status = ContractorApplication.Status.REVOKED
    application.revoked_at = timezone.now()
    application.revoked_by = consultant
    application.revocation_note = revocation_note
    application.save(
        update_fields=["status", "revoked_at", "revoked_by", "revocation_note"]
    )
    if not ContractorApplication.objects.filter(
        contractor_id=application.contractor_id,
        status=ContractorApplication.Status.APPROVED,
    ).exists():
        application.contractor.roles.remove(
            *Role.objects.filter(code=Role.Code.CONTRACTOR)
        )
    return application
