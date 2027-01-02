from decimal import ROUND_HALF_UP, Decimal

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from accounts.models import PlatformSettings
from orders.models import Order

from .models import Offer, Payment, Review, Visit


def commission_for(price, rate=None):
    """Prowizja platformy jest zawarta w cenie oferty i potrącana wykonawcy."""
    if rate is None:
        rate = PlatformSettings.get_commission_rate()
    amount = (price * rate).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return max(Decimal("0.01"), amount)


def _record_payment(offer, kind, amount):
    # get_or_create + unique_payment_kind_per_offer: powtórka nie dubluje operacji
    Payment.objects.get_or_create(offer=offer, kind=kind, defaults={"amount": amount})


def _settle_online(order, offer, kind):
    """Symulacja płatności online: blokada, prowizja po P1, wypłata po P2 (WF-13)."""
    if order.payment_method != Order.PaymentMethod.ONLINE:
        return
    commission = commission_for(offer.price, rate=offer.commission_rate)
    amounts = {
        Payment.Kind.CLIENT_HOLD: offer.price,
        Payment.Kind.COMMISSION: commission,
        Payment.Kind.PAYOUT: offer.price - commission,
        Payment.Kind.REFUND: offer.price,
    }
    _record_payment(offer, kind, amounts[kind])


def cash_commission_due(order, offer):
    """Przy gotówce wykonawca wpłaca prowizję z góry, zanim pozna adres (WU-21)."""
    return (
        order.payment_method == Order.PaymentMethod.CASH
        and not offer.payments.filter(kind=Payment.Kind.CASH_COMMISSION).exists()
    )


@transaction.atomic
def submit_offer(*, order_id, contractor, price, proposed_date, comment=""):
    # Rolę wykonawcy sprawdza widok (IsContractor).
    # TODO: tylko zlecenia z pasującym zakresem usług i obszarem (ContractorProfile)
    order = get_object_or_404(Order.objects.select_for_update(), pk=order_id)

    if order.created_by_id == contractor.id:
        raise PermissionDenied("Nie można złożyć oferty do własnego zlecenia.")
    if order.status not in Order.OFFERABLE_STATUSES:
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
    # Kolejność blokad: najpierw zlecenie, potem oferta - tak samo jak w submit_offer.
    # Blokada zlecenia serializuje równoległe akceptacje ofert do tego samego zlecenia,
    # więc nie ma deadlocka przy odrzucaniu pozostałych ofert.
    order_id = get_object_or_404(
        Offer.objects.values_list("order_id", flat=True), pk=offer_id
    )
    order = Order.objects.select_for_update().get(pk=order_id)
    offer = Offer.objects.select_for_update().get(pk=offer_id)

    if not order.is_managed_by(user):
        raise PermissionDenied(
            "Ofertę może zaakceptować tylko autor zlecenia "
            "lub konsultant przy zleceniu telefonicznym."
        )
    if order.status not in Order.OFFERABLE_STATUSES:
        raise ValidationError("Zlecenie ma już wybraną ofertę lub nie przyjmuje ofert.")
    if offer.status != Offer.Status.SUBMITTED:
        raise ValidationError("Można zaakceptować tylko złożoną ofertę.")

    try:
        with transaction.atomic():
            offer.status = Offer.Status.ACCEPTED
            offer.commission_rate = PlatformSettings.get_commission_rate()
            offer.save(update_fields=["status", "commission_rate"])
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

    _settle_online(order, offer, Payment.Kind.CLIENT_HOLD)
    # Kod wizyty generuje domyślnie generate_visit_code() (secrets, 4 cyfry)
    return Visit.objects.create(offer=offer, scheduled_date=offer.proposed_date)


def _lock_visit_and_order(visit_id, user):
    """Blokuje zlecenie i wizytę (w tej kolejności, jak w accept_offer).

    Wizyta niewidoczna dla użytkownika daje 404, tak jak w VisitDetailView.
    """
    visible_visits = Visit.objects.filter(
        Order.managed_by_q(user, prefix="offer__order__") | Q(offer__contractor=user)
    )
    order_id = get_object_or_404(
        visible_visits.values_list("offer__order_id", flat=True), pk=visit_id
    )
    order = Order.objects.select_for_update().get(pk=order_id)
    visit = (
        Visit.objects.select_for_update(of=("self",))
        .select_related("offer")
        .get(pk=visit_id)
    )
    return order, visit


def _require_contractor(visit, user):
    # Rolę wykonawcy sprawdza widok (IsContractor), tu tylko czy to wybrany wykonawca
    if visit.offer.contractor_id != user.id:
        raise PermissionDenied("Tę akcję może wykonać tylko wybrany wykonawca.")


@transaction.atomic
def start_visit(*, visit_id, user):
    # Kod wizyty obie strony porównują ustnie przy drzwiach, zanim wykonawca kliknie start
    order, visit = _lock_visit_and_order(visit_id, user)
    _require_contractor(visit, user)
    if visit.status != Visit.Status.SCHEDULED or order.status != Order.Status.ASSIGNED:
        raise ValidationError("Można rozpocząć tylko zaplanowaną wizytę.")
    if cash_commission_due(order, visit.offer):
        raise ValidationError("Najpierw wpłać prowizję, aby rozpocząć wizytę.")

    visit.status = Visit.Status.IN_PROGRESS
    visit.started_at = timezone.now()
    visit.save(update_fields=["status", "started_at"])

    order.status = Order.Status.IN_PROGRESS
    order.save(update_fields=["status", "updated_at"])
    return visit


@transaction.atomic
def pay_cash_commission(*, visit_id, user):
    """Symulowana wpłata prowizji przez wykonawcę przy płatności gotówką (WU-21)."""
    order, visit = _lock_visit_and_order(visit_id, user)
    _require_contractor(visit, user)
    if order.payment_method != Order.PaymentMethod.CASH:
        raise ValidationError(
            "Prowizję z góry wpłaca się tylko przy płatności gotówką."
        )
    if not cash_commission_due(order, visit.offer):
        raise ValidationError("Prowizja została już wpłacona.")

    _record_payment(
        visit.offer,
        Payment.Kind.CASH_COMMISSION,
        commission_for(visit.offer.price, rate=visit.offer.commission_rate),
    )
    return visit


@transaction.atomic
def cancel_visit(*, visit_id, user, kind, reason):
    """SC-01 i SC-02: wizyta anulowana, zlecenie wraca do wyboru wykonawcy.

    Kod wizyty traci ważność razem z wizytą, a kolejna wizyta dostanie nowy.
    Prowizja nie jest naliczana, więc zablokowane lub wpłacone środki wracają.
    """
    order, visit = _lock_visit_and_order(visit_id, user)
    if kind == Visit.CancelKind.NO_SHOW:
        if not order.is_managed_by(user):
            raise PermissionDenied(
                "Nieobecność wykonawcy zgłasza zleceniodawca "
                "lub konsultant przy zleceniu telefonicznym."
            )
        if visit.status != Visit.Status.SCHEDULED:
            raise ValidationError("Nieobecność można zgłosić tylko przed wizytą.")
        if visit.scheduled_date > timezone.localdate():
            raise ValidationError(
                "Nieobecność można zgłosić najwcześniej w dniu wizyty."
            )
    else:
        _require_contractor(visit, user)
        if visit.status not in (Visit.Status.SCHEDULED, Visit.Status.IN_PROGRESS):
            raise ValidationError("Tej wizyty nie można już anulować.")
    offer = visit.offer
    if offer.visits.exclude(pk=visit.pk).exists():
        # Poprawka po reklamacji - prowizja już naliczona, sprawę prowadzi konsultant
        raise ValidationError("Wizytę poprawkową rozlicza konsultant.")

    visit.status = Visit.Status.CANCELLED
    visit.cancel_kind = kind
    visit.cancel_reason = reason.strip()
    visit.save(update_fields=["status", "cancel_kind", "cancel_reason"])

    if offer.payments.filter(kind=Payment.Kind.CLIENT_HOLD).exists():
        _record_payment(offer, Payment.Kind.REFUND, offer.price)
    cash_commission = offer.payments.filter(kind=Payment.Kind.CASH_COMMISSION).first()
    if cash_commission is not None:
        _record_payment(offer, Payment.Kind.COMMISSION_REFUND, cash_commission.amount)

    # Ten wykonawca odpada, oferty odrzucone przy akceptacji wracają do wyboru.
    # Oferty z anulowaną wizytą (wcześniejsze SC-01/SC-02) zostają odrzucone.
    offer.status = Offer.Status.REJECTED
    offer.save(update_fields=["status"])
    Offer.objects.filter(order=order, status=Offer.Status.REJECTED).exclude(
        visits__status=Visit.Status.CANCELLED
    ).update(status=Offer.Status.SUBMITTED)

    order.status = (
        Order.Status.AWAITING_CONTRACTOR
        if order.channel == Order.Channel.PHONE
        else Order.Status.AWAITING_OFFERS
    )
    order.contractor = None
    order.payment_method = None
    order.save(update_fields=["status", "contractor", "payment_method", "updated_at"])
    return visit


@transaction.atomic
def finish_visit(*, visit_id, user):
    order, visit = _lock_visit_and_order(visit_id, user)
    _require_contractor(visit, user)
    if (
        visit.status != Visit.Status.IN_PROGRESS
        or order.status != Order.Status.IN_PROGRESS
    ):
        raise ValidationError("Można zakończyć tylko rozpoczętą wizytę.")

    visit.status = Visit.Status.COMPLETED
    visit.finished_at = timezone.now()
    visit.save(update_fields=["status", "finished_at"])

    # Zlecenie czeka na P1/P2 zleceniodawcy - brak odpowiedzi nie zamyka go
    order.status = Order.Status.AWAITING_ACCEPTANCE
    order.save(update_fields=["status", "updated_at"])
    return visit


@transaction.atomic
def confirm_visit(
    *, visit_id, user, step, answer, complaint_description="", complaint_photo=None
):
    """P1: czy praca została wykonana, P2: czy wykonano ją prawidłowo.

    Odpowiada zleceniodawca (przy zleceniu telefonicznym konsultant). Zgodnie z SC-04:
    "Nie" na P1 przekazuje zlecenie konsultantowi do wyjaśnienia, a "Tak" na P1
    i "Nie" na P2 otwiera reklamację.
    """
    order, visit = _lock_visit_and_order(visit_id, user)
    # Przy zleceniu telefonicznym odpowiedzi dzwoniącego wpisuje konsultant (UC-05)
    if not order.is_managed_by(user):
        raise PermissionDenied(
            "Na P1 i P2 odpowiada tylko zleceniodawca "
            "lub konsultant przy zleceniu telefonicznym."
        )
    if (
        visit.status != Visit.Status.COMPLETED
        or order.status != Order.Status.AWAITING_ACCEPTANCE
    ):
        raise ValidationError("Zlecenie nie czeka na potwierdzenie wykonania.")

    now = timezone.now()
    cleaned_description = complaint_description.strip()
    if step == "P1":
        if visit.p1_answer is not None:
            raise ValidationError("Odpowiedź P1 została już udzielona.")
        if not answer and not cleaned_description:
            raise ValidationError({"complaint_description": "Opisz, co się stało."})
        visit.p1_answer = answer
        visit.p1_answered_at = now
        update_fields = ["p1_answer", "p1_answered_at"]
    else:
        if visit.p1_answer is not True:
            raise ValidationError("Najpierw potwierdź, że praca została wykonana (P1).")
        if visit.p2_answer is not None:
            raise ValidationError("Odpowiedź P2 została już udzielona.")
        if not answer and not cleaned_description:
            raise ValidationError({"complaint_description": "Opisz powód reklamacji."})
        visit.p2_answer = answer
        visit.p2_answered_at = now
        update_fields = ["p2_answer", "p2_answered_at"]

    if not answer:
        visit.complaint_description = cleaned_description
        update_fields.append("complaint_description")
        if complaint_photo is not None:
            visit.complaint_photo = complaint_photo
            update_fields.append("complaint_photo")
    visit.save(update_fields=update_fields)

    if step == "P1":
        if answer:
            _settle_online(order, visit.offer, Payment.Kind.COMMISSION)
            return visit
        order.status = Order.Status.UNDER_CLARIFICATION
    else:
        # Przy reklamacji wypłata czeka na decyzję konsultanta
        if answer:
            _settle_online(order, visit.offer, Payment.Kind.PAYOUT)
        order.status = Order.Status.COMPLETED if answer else Order.Status.COMPLAINT

    order.save(update_fields=["status", "updated_at"])
    return visit


@transaction.atomic
def review_visit(*, visit_id, user, rating, comment=""):
    """Ocena wykonawcy (1-5) i opcjonalny komentarz po potwierdzeniu P2 = Tak (WU-12)."""
    order, visit = _lock_visit_and_order(visit_id, user)
    if not order.is_managed_by(user):
        raise PermissionDenied(
            "Ocenę może wystawić tylko zleceniodawca "
            "lub konsultant przy zleceniu telefonicznym."
        )
    if (
        visit.status != Visit.Status.COMPLETED
        or visit.p2_answer is not True
        or order.status != Order.Status.COMPLETED
    ):
        raise ValidationError(
            "Wykonawcę można ocenić dopiero po potwierdzeniu zakończenia pracy."
        )

    try:
        with transaction.atomic():
            Review.objects.create(
                visit=visit,
                rating=rating,
                comment=comment.strip(),
            )
    except IntegrityError as error:
        raise ValidationError("Ocena do tej wizyty została już wystawiona.") from error

    return Visit.objects.select_related(
        "offer__order__category", "offer__contractor", "review"
    ).get(pk=visit.pk)


ISSUE_STATUSES = (Order.Status.UNDER_CLARIFICATION, Order.Status.COMPLAINT)


@transaction.atomic
def resolve_order_issue(
    *, order_id, user, decision, note, rework_date=None, agreed_amount=None
):
    """Konsultant rozpatruje sprawę po P1 = Nie albo P2 = Nie (WU-29, UC-07 2a/3a).

    Rozstrzygnięcie zapisujemy na wizycie, której dotyczy zgłoszenie.
    CLOSED zamyka zlecenie, REWORK tworzy nową wizytę tego samego wykonawcy,
    PARTIAL zamyka zlecenie z obniżoną, uzgodnioną kwotą (SC-03).
    """
    # Rolę konsultanta sprawdza widok (IsConsultant)
    # Kolejność blokad jak w _lock_visit_and_order: najpierw zlecenie, potem wizyta
    order = get_object_or_404(Order.objects.select_for_update(), pk=order_id)
    if order.status not in ISSUE_STATUSES:
        raise ValidationError(
            "Rozpatrzyć można tylko zlecenie do wyjaśnienia lub z reklamacją."
        )
    visit = (
        Visit.objects.select_for_update()
        .filter(offer__order=order, status=Visit.Status.COMPLETED)
        .order_by("-created_at")
        .first()
    )
    if visit is None or visit.resolution:
        raise ValidationError("Brak wizyty, której dotyczy zgłoszenie.")
    offer = visit.offer
    # Stawka zapamiętana na ofercie przy akceptacji - zmiana w panelu admina jej nie rusza
    commission = commission_for(offer.price, rate=offer.commission_rate)
    if decision == Visit.Resolution.PARTIAL and not (
        commission < agreed_amount < offer.price
    ):
        raise ValidationError(
            {
                "agreed_amount": f"Kwota musi być większa od prowizji ({commission} zł) "
                f"i mniejsza od ceny oferty ({offer.price} zł)."
            }
        )

    visit.resolution = decision
    visit.resolution_note = note.strip()
    visit.agreed_amount = agreed_amount
    visit.resolved_at = timezone.now()
    visit.resolved_by = user
    visit.save(
        update_fields=[
            "resolution",
            "resolution_note",
            "agreed_amount",
            "resolved_at",
            "resolved_by",
        ]
    )

    if decision == Visit.Resolution.REWORK:
        # Nowa wizyta dostaje nowy kod (generate_visit_code), dalej zwykłe P1/P2
        Visit.objects.create(offer=offer, scheduled_date=rework_date)
        order.status = Order.Status.ASSIGNED
    elif decision == Visit.Resolution.PARTIAL:
        # Obniżka jako osobna operacja - bez nadpisywania historii rozliczeń.
        # Prowizja naliczana raz, od ceny oferty (SC-04); przy P1 = Nie jeszcze jej nie ma.
        reduction = offer.price - agreed_amount
        if order.payment_method == Order.PaymentMethod.ONLINE:
            # Różnica z zablokowanych środków wraca do zleceniodawcy
            _record_payment(offer, Payment.Kind.REFUND, reduction)
            _settle_online(order, offer, Payment.Kind.COMMISSION)
            _record_payment(offer, Payment.Kind.PAYOUT, agreed_amount - commission)
        else:
            # Gotówka - zleceniodawca płaci wykonawcy mniej, zapisujemy samą korektę
            _record_payment(offer, Payment.Kind.ADJUSTMENT, reduction)
        order.status = Order.Status.COMPLETED
    else:
        # Reklamacja (P1 = Tak) zamknięta - wykonawca dostaje wstrzymaną wypłatę.
        # Wyjaśnienie (P1 = Nie) zamknięte - praca niewykonana, środki wracają.
        settlement = (
            Payment.Kind.PAYOUT
            if order.status == Order.Status.COMPLAINT
            else Payment.Kind.REFUND
        )
        _settle_online(order, visit.offer, settlement)
        order.status = Order.Status.COMPLETED
    order.save(update_fields=["status", "updated_at"])
    return order
