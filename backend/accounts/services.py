from django.db import transaction
from django.db.models import Q
from rest_framework.exceptions import ValidationError
from rest_framework_simplejwt.token_blacklist.models import (
    BlacklistedToken,
    OutstandingToken,
)

from offers.models import Offer
from orders.models import Order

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

    # Zapisani odbiorcy to dane osób trzecich - usuwamy je razem z kontem (WU-16)
    user.saved_recipients.all().delete()

    # TODO: adresy i dane odbiorców w zakończonych zleceniach (osobna decyzja RODO)
    user.username = f"usuniety-{user.pk}"
    user.email = f"usuniety-{user.pk}@drobnapomoc.invalid"
    user.first_name = "Usunięty"
    user.last_name = "użytkownik"
    user.phone_number = ""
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
