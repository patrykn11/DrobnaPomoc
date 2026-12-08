from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from offers.models import Offer

from .models import Order

CANCELLABLE_ORDER_STATUSES = {
    Order.Status.AWAITING_OFFERS,
    Order.Status.AWAITING_CONTRACTOR,
}


@transaction.atomic
def create_order(
    *,
    user,
    category,
    description,
    street,
    building_number,
    postal_code,
    city,
    requested_date=None,
    is_flexible_date=False,
    preferred_time_of_day="",
    apartment_number="",
    photo=None,
    recipient_name="",
    recipient_phone="",
    recipient_consent=False,
):
    # TODO: uprawnienia ról (zleceniodawca / konsultant dla kanału PHONE)
    recipient_name = recipient_name.strip()
    recipient_phone = recipient_phone.strip()

    errors = {}
    if not category.is_active:
        errors["category"] = "Wybrana kategoria usług jest nieaktywna."

    if not is_flexible_date and requested_date is None:
        errors["requested_date"] = "Wybierz termin lub zaznacz termin elastyczny."
    elif requested_date is not None and requested_date < timezone.localdate():
        errors["requested_date"] = "Termin nie może być w przeszłości."

    if recipient_name:
        if not recipient_phone:
            errors["recipient_phone"] = (
                "Numer telefonu odbiorcy jest wymagany przy zleceniu dla bliskiej osoby."
            )
        if not recipient_consent:
            errors["recipient_consent"] = (
                "Zgoda odbiorcy jest wymagana przy zleceniu dla bliskiej osoby."
            )
    elif recipient_phone:
        errors["recipient_name"] = (
            "Imię i nazwisko odbiorcy jest wymagane, gdy podano jego numer telefonu."
        )
        if not recipient_consent:
            errors["recipient_consent"] = (
                "Zgoda odbiorcy jest wymagana przy zleceniu dla bliskiej osoby."
            )

    if errors:
        raise ValidationError(errors)

    return Order.objects.create(
        created_by=user,
        category=category,
        description=description,
        requested_date=requested_date,
        is_flexible_date=is_flexible_date,
        preferred_time_of_day=preferred_time_of_day,
        street=street,
        building_number=building_number,
        apartment_number=apartment_number,
        postal_code=postal_code,
        city=city,
        photo=photo if photo is not None else "",
        channel=Order.Channel.WEB,
        recipient_name=recipient_name,
        recipient_phone=recipient_phone,
        recipient_consent=recipient_consent,
        status=Order.Status.AWAITING_OFFERS,
    )


@transaction.atomic
def cancel_order(*, order_id, user):
    # TODO: uprawnienia ról (zleceniodawca / konsultant)
    order = get_object_or_404(
        Order.objects.select_related("category", "contractor").select_for_update(
            of=("self",)
        ),
        pk=order_id,
    )

    if order.created_by_id != user.id:
        raise PermissionDenied("Zlecenie może anulować tylko jego autor.")

    if order.status not in CANCELLABLE_ORDER_STATUSES:
        raise ValidationError("Zlecenie można anulować tylko przed wyborem wykonawcy.")

    order.status = Order.Status.CANCELLED
    order.save(update_fields=["status", "updated_at"])

    Offer.objects.filter(order=order, status=Offer.Status.SUBMITTED).update(
        status=Offer.Status.REJECTED
    )
    return order
