from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework_simplejwt.token_blacklist.models import (
    BlacklistedToken,
    OutstandingToken,
)

from offers.models import Offer, Visit
from orders.models import Order

from .models import Role, User

FINISHED_ORDER_STATUSES = (Order.Status.COMPLETED, Order.Status.CANCELLED)


@transaction.atomic
def delete_account(*, user):
    """Usunięcie konta i wycofanie zgody RODO (WU-03, WF-02).

    Zamiast fizycznego DELETE anonimizujemy dane osobowe: zlecenia, oferty
    i rozliczenia zostają w historii (FK z PROTECT), ale bez danych osoby.
    """
    active_orders = Order.objects.filter(
        Q(created_by=user) | Q(contractor=user)
    ).exclude(status__in=FINISHED_ORDER_STATUSES)
    if active_orders.exists():
        raise ValidationError(
            "Najpierw zakończ albo anuluj trwające zlecenia, potem usuń konto."
        )

    # Niewybrane oferty wykonawcy nie mogą wisieć na zleceniach innych osób
    Offer.objects.filter(contractor=user, status=Offer.Status.SUBMITTED).update(
        status=Offer.Status.WITHDRAWN
    )

    # TODO: adresy i dane odbiorców w zakończonych zleceniach (osobna decyzja RODO)
    user.username = f"usuniety-{user.pk}"
    user.email = f"usuniety-{user.pk}@drobnapomoc.invalid"
    user.first_name = "Usunięty"
    user.last_name = "użytkownik"
    user.phone_number = ""
    user.is_blocked = False
    user.blocked_reason = ""
    user.blocked_at = None
    user.blocked_by = None
    user.is_active = False
    user.set_unusable_password()
    user.save()

    profile = getattr(user, "contractor_profile", None)
    if profile is not None:
        profile.description = ""
        profile.save(update_fields=["description"])

    # Wylogowanie ze wszystkich urządzeń - żaden refresh token nie da nowej sesji
    for token in OutstandingToken.objects.filter(user=user):
        BlacklistedToken.objects.get_or_create(token=token)


@transaction.atomic
def block_user(*, target_user_id, actor, reason):
    """Blokada konta z powodem (WU-31, UC-09).

    Zablokowany użytkownik może się zalogować (widzi powód i telefon do konsultanta),
    ale nie może wykonywać operacji. Otwarte oferty wykonawcy są wycofywane,
    a przypisane zlecenia trafiają do wyjaśnienia przez konsultanta.
    """
    target_user = get_object_or_404(
        User.objects.select_for_update(), pk=target_user_id, is_active=True
    )
    if target_user.id == actor.id:
        raise ValidationError("Nie możesz zablokować własnego konta.")

    cleaned_reason = reason.strip()
    if not cleaned_reason:
        raise ValidationError({"reason": "Podaj powód blokady konta."})

    target_user.is_blocked = True
    target_user.blocked_reason = cleaned_reason
    target_user.blocked_at = timezone.now()
    target_user.blocked_by = actor
    target_user.save(
        update_fields=[
            "is_blocked",
            "blocked_reason",
            "blocked_at",
            "blocked_by",
            "updated_at",
        ]
    )

    Offer.objects.filter(contractor=target_user, status=Offer.Status.SUBMITTED).update(
        status=Offer.Status.WITHDRAWN
    )

    client_open_orders = list(
        Order.objects.select_for_update().filter(
            created_by=target_user,
            channel=Order.Channel.WEB,
            status__in=Order.OFFERABLE_STATUSES,
        )
    )
    if client_open_orders:
        Offer.objects.filter(
            order__in=client_open_orders, status=Offer.Status.SUBMITTED
        ).update(status=Offer.Status.REJECTED)
        for order in client_open_orders:
            order.status = Order.Status.CANCELLED
            order.save(update_fields=["status", "updated_at"])

    assigned_orders = list(
        Order.objects.select_for_update().filter(
            contractor=target_user,
            status__in=(Order.Status.ASSIGNED, Order.Status.IN_PROGRESS),
        )
    )
    if assigned_orders:
        Visit.objects.filter(
            offer__order__in=assigned_orders,
            status__in=(Visit.Status.SCHEDULED, Visit.Status.IN_PROGRESS),
        ).update(
            status=Visit.Status.CANCELLED,
            cancel_reason="Konto wykonawcy zostało zablokowane.",
        )
        for order in assigned_orders:
            order.status = Order.Status.UNDER_CLARIFICATION
            order.save(update_fields=["status", "updated_at"])

    return User.objects.prefetch_related("roles").get(pk=target_user.pk)


@transaction.atomic
def unblock_user(*, target_user_id):
    """Odblokowanie konta przez administratora (WU-31)."""
    target_user = get_object_or_404(
        User.objects.select_for_update(), pk=target_user_id, is_active=True
    )
    target_user.is_blocked = False
    target_user.blocked_reason = ""
    target_user.blocked_at = None
    target_user.blocked_by = None
    target_user.save(
        update_fields=[
            "is_blocked",
            "blocked_reason",
            "blocked_at",
            "blocked_by",
            "updated_at",
        ]
    )
    return User.objects.prefetch_related("roles").get(pk=target_user.pk)


@transaction.atomic
def update_staff_roles(*, target_user_id, actor, is_consultant=None, is_admin=None):
    """Nadawanie i odbieranie ról konsultanta oraz administratora (WU-32)."""
    target_user = get_object_or_404(
        User.objects.select_for_update(), pk=target_user_id, is_active=True
    )
    if target_user.id == actor.id and is_admin is False:
        raise ValidationError("Nie możesz odebrać sobie roli administratora.")

    role_changes = (
        (Role.Code.CONSULTANT, is_consultant),
        (Role.Code.ADMIN, is_admin),
    )
    for role_code, enabled in role_changes:
        if enabled is None:
            continue
        role, _ = Role.objects.get_or_create(code=role_code)
        if enabled:
            target_user.roles.add(role)
        else:
            target_user.roles.remove(role)

    return User.objects.prefetch_related("roles").get(pk=target_user.pk)
