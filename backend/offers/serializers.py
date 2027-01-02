from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from orders.models import Order

from .models import Offer, Payment, Review, Visit
from .services import cash_commission_due, commission_for


class OpenOrderSerializer(serializers.ModelSerializer):
    """Zlecenie widziane przez wykonawcę przed akceptacją oferty.

    Celowo jawna lista pól: bez ulicy, numerów, kodu pocztowego, danych odbiorcy
    i zdjęcia (zdjęcie może zdradzić adres, WNF-03).
    """

    category_name = serializers.CharField(source="category.name", read_only=True)

    class Meta:
        model = Order
        fields = [
            "id",
            "category",
            "category_name",
            "city",
            "description",
            "requested_date",
            "is_flexible_date",
            "preferred_time_of_day",
            "created_at",
        ]
        read_only_fields = fields


class OfferCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Offer
        fields = ["price", "proposed_date", "comment"]

    def validate_proposed_date(self, value):
        if value < timezone.localdate():
            raise serializers.ValidationError("Termin nie może być w przeszłości.")
        return value


class OfferSerializer(serializers.ModelSerializer):
    contractor_name = serializers.SerializerMethodField()
    visit_id = serializers.SerializerMethodField()

    class Meta:
        model = Offer
        fields = [
            "id",
            "order",
            "contractor",
            "contractor_name",
            "price",
            "proposed_date",
            "comment",
            "status",
            "created_at",
            "visit_id",
        ]
        read_only_fields = fields

    def get_contractor_name(self, offer):
        return offer.contractor.get_full_name()

    def get_visit_id(self, offer):
        # Adnotacja active_visit_id z with_active_visit_id(); bez niej None
        return getattr(offer, "active_visit_id", None)


class MyOfferSerializer(OfferSerializer):
    """Oferta wykonawcy z podstawowymi danymi zlecenia, bez pełnego adresu."""

    order_city = serializers.CharField(source="order.city", read_only=True)
    order_category_name = serializers.CharField(
        source="order.category.name", read_only=True
    )
    order_requested_date = serializers.DateField(
        source="order.requested_date", read_only=True
    )
    order_is_flexible_date = serializers.BooleanField(
        source="order.is_flexible_date", read_only=True
    )
    order_preferred_time_of_day = serializers.CharField(
        source="order.preferred_time_of_day", read_only=True
    )
    # Wykonawca widzi etap zlecenia, np. reklamację po zakończonej wizycie
    order_status = serializers.CharField(source="order.status", read_only=True)

    class Meta(OfferSerializer.Meta):
        fields = OfferSerializer.Meta.fields + [
            "order_city",
            "order_category_name",
            "order_requested_date",
            "order_is_flexible_date",
            "order_preferred_time_of_day",
            "order_status",
        ]
        read_only_fields = fields


class AcceptOfferSerializer(serializers.Serializer):
    payment_method = serializers.ChoiceField(choices=Order.PaymentMethod.choices)


class ConfirmVisitSerializer(serializers.Serializer):
    step = serializers.ChoiceField(choices=["P1", "P2"])
    # required=True: brak odpowiedzi nie może zostać potraktowany jak "tak" ani "nie"
    answer = serializers.BooleanField(required=True)
    complaint_description = serializers.CharField(
        required=False, allow_blank=True, default=""
    )
    complaint_photo = serializers.ImageField(required=False, allow_null=True)


class CancelVisitSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=Visit.CancelKind.choices)
    reason = serializers.CharField(max_length=2000)

    def validate_reason(self, value):
        if not value.strip():
            raise serializers.ValidationError("Podaj powód anulowania.")
        return value


class ResolveIssueSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=Visit.Resolution.choices)
    note = serializers.CharField(max_length=2000)
    rework_date = serializers.DateField(required=False)
    agreed_amount = serializers.DecimalField(
        max_digits=10, decimal_places=2, min_value=Decimal("0.01"), required=False
    )

    def validate_note(self, value):
        if not value.strip():
            raise serializers.ValidationError("Opisz, jak rozstrzygnięto sprawę.")
        return value

    def validate_rework_date(self, value):
        if value < timezone.localdate():
            raise serializers.ValidationError("Termin nie może być w przeszłości.")
        return value

    def validate(self, attrs):
        if attrs["decision"] == Visit.Resolution.REWORK:
            if not attrs.get("rework_date"):
                raise serializers.ValidationError(
                    {"rework_date": "Podaj termin poprawki."}
                )
        else:
            attrs.pop("rework_date", None)
        if attrs["decision"] == Visit.Resolution.PARTIAL:
            if attrs.get("agreed_amount") is None:
                raise serializers.ValidationError(
                    {"agreed_amount": "Podaj uzgodnioną kwotę."}
                )
        else:
            attrs.pop("agreed_amount", None)
        return attrs


class ReviewSerializer(serializers.ModelSerializer):
    class Meta:
        model = Review
        fields = ["id", "rating", "comment", "created_at"]
        read_only_fields = fields


class ReviewCreateSerializer(serializers.Serializer):
    rating = serializers.IntegerField(min_value=1, max_value=5)
    comment = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=1000
    )


HIDDEN_UNTIL_COMMISSION = (
    "street",
    "building_number",
    "apartment_number",
    "postal_code",
    "recipient_name",
    "recipient_phone",
)
# Szczegóły zlecenia mają dodatkowo zdjęcie, które może zdradzić adres (WNF-03)
ORDER_HIDDEN_UNTIL_COMMISSION = HIDDEN_UNTIL_COMMISSION + ("photo",)


def payment_rows(offer):
    """Symulowane rozliczenia oferty (WF-13) - wspólny format dla API."""
    return [
        {
            "id": payment.pk,
            "kind": payment.kind,
            "kind_label": payment.get_kind_display(),
            "amount": str(payment.amount),
            "created_at": payment.created_at,
        }
        for payment in offer.payments.all()
    ]


class VisitSerializer(serializers.ModelSerializer):
    """Szczegóły wizyty z kodem i pełnym adresem.

    Tylko dla zleceniodawcy i wybranego wykonawcy - pilnuje tego queryset w widoku.
    """

    order = serializers.IntegerField(source="offer.order_id", read_only=True)
    order_status = serializers.CharField(source="offer.order.status", read_only=True)
    order_channel = serializers.CharField(source="offer.order.channel", read_only=True)
    category_name = serializers.CharField(
        source="offer.order.category.name", read_only=True
    )
    price = serializers.DecimalField(
        source="offer.price", max_digits=10, decimal_places=2, read_only=True
    )
    contractor = serializers.IntegerField(source="offer.contractor_id", read_only=True)
    contractor_name = serializers.SerializerMethodField()
    street = serializers.CharField(source="offer.order.street", read_only=True)
    building_number = serializers.CharField(
        source="offer.order.building_number", read_only=True
    )
    apartment_number = serializers.CharField(
        source="offer.order.apartment_number", read_only=True
    )
    postal_code = serializers.CharField(
        source="offer.order.postal_code", read_only=True
    )
    city = serializers.CharField(source="offer.order.city", read_only=True)
    recipient_name = serializers.CharField(
        source="offer.order.recipient_name", read_only=True
    )
    recipient_phone = serializers.CharField(
        source="offer.order.recipient_phone", read_only=True
    )
    review = serializers.SerializerMethodField()
    payment_method = serializers.SerializerMethodField()
    payments = serializers.SerializerMethodField()
    commission_amount = serializers.SerializerMethodField()
    commission_due = serializers.SerializerMethodField()

    class Meta:
        model = Visit
        fields = [
            "id",
            "offer",
            "order",
            "order_status",
            "order_channel",
            "category_name",
            "price",
            "contractor",
            "contractor_name",
            "scheduled_date",
            "code",
            "status",
            "started_at",
            "finished_at",
            "cancel_kind",
            "cancel_reason",
            "p1_answer",
            "p1_answered_at",
            "p2_answer",
            "p2_answered_at",
            "complaint_description",
            "complaint_photo",
            "street",
            "building_number",
            "apartment_number",
            "postal_code",
            "city",
            "recipient_name",
            "recipient_phone",
            "review",
            "payment_method",
            "payments",
            "commission_amount",
            "commission_due",
        ]
        read_only_fields = fields

    def get_payment_method(self, visit):
        offer = visit.offer
        if offer.status == Offer.Status.ACCEPTED:
            return offer.order.payment_method
        # Po anulowaniu (SC-01/SC-02) zlecenie nie ma już metody płatności albo ma
        # metodę kolejnej oferty - formę płatności tej oferty widać po jej rozliczeniach
        kinds = {payment.kind for payment in offer.payments.all()}
        if Payment.Kind.CLIENT_HOLD in kinds:
            return Order.PaymentMethod.ONLINE
        if Payment.Kind.CASH_COMMISSION in kinds:
            return Order.PaymentMethod.CASH
        return None

    def get_payments(self, visit):
        return payment_rows(visit.offer)

    def get_commission_amount(self, visit):
        return str(commission_for(visit.offer.price, rate=visit.offer.commission_rate))

    def get_commission_due(self, visit):
        if visit.status == Visit.Status.CANCELLED:
            return False
        return cash_commission_due(visit.offer.order, visit.offer)

    def to_representation(self, visit):
        data = super().to_representation(visit)
        request = self.context.get("request")
        # Przy gotówce wykonawca poznaje adres dopiero po wpłacie prowizji (WU-21).
        # Ukrywamy tylko przed nim - zleceniodawca i konsultanci widzą adres.
        # Bez requestu w kontekście ukrywamy - bezpieczniej niż odsłonić.
        hide_from_viewer = (
            request is None or request.user.id == visit.offer.contractor_id
        )
        # Po anulowaniu (SC-01/SC-02) wykonawca nie potrzebuje już adresu
        cancelled = visit.status == Visit.Status.CANCELLED
        if (data["commission_due"] or cancelled) and hide_from_viewer:
            for field in HIDDEN_UNTIL_COMMISSION:
                data[field] = None
        if cancelled:
            # Kod anulowanej wizyty jest nieważny (SC-01)
            data["code"] = None
        return data

    def get_contractor_name(self, visit):
        return visit.offer.contractor.get_full_name()

    def get_review(self, visit):
        try:
            review = visit.review
        except Review.DoesNotExist:
            return None
        return ReviewSerializer(review).data
