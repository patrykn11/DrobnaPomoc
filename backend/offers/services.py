from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import PermissionDenied, ValidationError

from orders.models import Order

from .models import Offer, Visit


@transaction.atomic
def submit_offer(*, order_id, contractor, price, proposed_date, comment=""):
    # TODO: tylko zweryfikowany wykonawca z pasującym zakresem usług (ContractorProfile)
    order = get_object_or_404(Order.objects.select_for_update(), pk=order_id)

    if order.created_by_id == contractor.id:
        raise PermissionDenied("Nie można złożyć oferty do własnego zlecenia.")
    if order.status != Order.Status.AWAITING_OFFERS:
        raise ValidationError("Zlecenie nie przyjmuje już ofert.")
    if (
        Offer.objects.filter(order=order, contractor=contractor)
        .exclude(status=Offer.Status.WITHDRAWN)
        .exists()
    ):
        raise ValidationError("Masz już aktywną ofertę do tego zlecenia.")

    try:
        with transaction.atomic():
            return Offer.objects.create(
                order=order,
                contractor=contractor,
                price=price,
                proposed_date=proposed_date,
                comment=comment,
            )
    except IntegrityError as error:
        # Wyścig dwóch równoczesnych żądań - pilnuje unique_active_offer_per_contractor
        raise ValidationError("Masz już aktywną ofertę do tego zlecenia.") from error


@transaction.atomic
def withdraw_offer(*, offer_id, user):
    offer = get_object_or_404(Offer.objects.select_for_update(), pk=offer_id)

    if offer.contractor_id != user.id:
        raise PermissionDenied("Możesz wycofać tylko własną ofertę.")
    if offer.status != Offer.Status.SUBMITTED:
        raise ValidationError("Można wycofać tylko złożoną ofertę.")

    offer.status = Offer.Status.WITHDRAWN
    offer.save(update_fields=["status"])
    return offer


@transaction.atomic
def accept_offer(*, offer_id, user, payment_method):
    # TODO: uprawnienia ról; zabezpieczenie płatności online / wpłata prowizji
    # przy gotówce przed ujawnieniem adresu (WS-06, WU-21)
    # FOR UPDATE na JOIN blokuje naraz wiersz oferty i zlecenia
    offer = get_object_or_404(
        Offer.objects.select_related("order").select_for_update(), pk=offer_id
    )
    order = offer.order

    if order.created_by_id != user.id:
        raise PermissionDenied("Ofertę może zaakceptować tylko autor zlecenia.")
    if order.status != Order.Status.AWAITING_OFFERS:
        raise ValidationError("Zlecenie ma już wybraną ofertę lub nie przyjmuje ofert.")
    if offer.status != Offer.Status.SUBMITTED:
        raise ValidationError("Można zaakceptować tylko złożoną ofertę.")

    try:
        with transaction.atomic():
            offer.status = Offer.Status.ACCEPTED
            offer.save(update_fields=["status"])
    except IntegrityError as error:
        # Wyścig - pilnuje unique_accepted_offer_per_order
        raise ValidationError("Zlecenie ma już zaakceptowaną ofertę.") from error

    Offer.objects.filter(order=order, status=Offer.Status.SUBMITTED).exclude(
        pk=offer.pk
    ).update(status=Offer.Status.REJECTED)

    order.status = Order.Status.ASSIGNED
    order.contractor = offer.contractor
    order.payment_method = payment_method
    order.save(update_fields=["status", "contractor", "payment_method", "updated_at"])

    # Kod wizyty generuje domyślnie generate_visit_code() (secrets, 4 cyfry)
    return Visit.objects.create(offer=offer, scheduled_date=offer.proposed_date)
