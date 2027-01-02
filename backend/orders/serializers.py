from decimal import Decimal

from rest_framework import serializers

from offers.models import Offer, Review, Visit
from offers.serializers import ORDER_HIDDEN_UNTIL_COMMISSION, payment_rows
from offers.services import cash_commission_due

from .models import ContactAttempt, Order, SavedRecipient, ServiceCategory


class ServiceCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = ServiceCategory
        fields = ["id", "name", "min_price", "max_price"]
        read_only_fields = fields


class AdminServiceCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = ServiceCategory
        fields = ["id", "name", "min_price", "max_price", "is_active"]
        read_only_fields = ["id"]

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Podaj nazwę kategorii.")
        existing = ServiceCategory.objects.filter(name__iexact=cleaned)
        if self.instance is not None:
            existing = existing.exclude(pk=self.instance.pk)
        if existing.exists():
            raise serializers.ValidationError("Kategoria o tej nazwie już istnieje.")
        return cleaned

    def validate(self, attrs):
        min_price = attrs.get(
            "min_price", self.instance.min_price if self.instance else None
        )
        max_price = attrs.get(
            "max_price", self.instance.max_price if self.instance else None
        )
        if min_price is not None and max_price is not None and max_price < min_price:
            raise serializers.ValidationError(
                {"max_price": "Cena maksymalna nie może być niższa od minimalnej."}
            )
        return attrs


class OrderCreateSerializer(serializers.ModelSerializer):
    # Walidacja domenowa (aktywna kategoria, termin, dane odbiorcy) jest w orders/services.py.
    # Kanał zlecenia ustala backend; klient nie może przesłać go w tym serializerze.
    class Meta:
        model = Order
        fields = [
            "category",
            "description",
            "requested_date",
            "is_flexible_date",
            "preferred_time_of_day",
            "street",
            "building_number",
            "apartment_number",
            "postal_code",
            "city",
            "photo",
            "recipient_name",
            "recipient_phone",
            "recipient_consent",
        ]


class PhoneOrderCreateSerializer(OrderCreateSerializer):
    recipient_name = serializers.CharField(max_length=150)
    recipient_phone = serializers.RegexField(r"^\+?[0-9]{9,15}$", max_length=20)
    recipient_consent = serializers.BooleanField(required=True)
    quoted_price = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        min_value=Decimal("0.01"),
    )

    class Meta(OrderCreateSerializer.Meta):
        fields = OrderCreateSerializer.Meta.fields + ["quoted_price"]


class OrderListSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    offers_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Order
        fields = [
            "id",
            "category",
            "category_name",
            "description",
            "city",
            "requested_date",
            "is_flexible_date",
            "preferred_time_of_day",
            "status",
            "channel",
            "recipient_name",
            "offers_count",
            "created_at",
        ]
        read_only_fields = fields


class OrderDetailSerializer(serializers.ModelSerializer):
    """Pełne szczegóły zlecenia z adresem.

    Widoczne dla autora zlecenia, konsultantów (w przypadku zleceń
    telefonicznych) oraz przypisanego wykonawcy.
    Dostęp kontroluje queryset w OrderDetailView."""

    category_name = serializers.CharField(source="category.name", read_only=True)
    contractor_name = serializers.SerializerMethodField()
    review = serializers.SerializerMethodField()
    can_review = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            "id",
            "created_by",
            "category",
            "category_name",
            "description",
            "requested_date",
            "is_flexible_date",
            "preferred_time_of_day",
            "street",
            "building_number",
            "apartment_number",
            "postal_code",
            "city",
            "photo",
            "channel",
            "recipient_name",
            "recipient_phone",
            "recipient_consent",
            "quoted_price",
            "payment_method",
            "contractor",
            "contractor_name",
            "status",
            "review",
            "can_review",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_contractor_name(self, order):
        if order.contractor is None:
            return None
        return order.contractor.get_full_name().strip() or order.contractor.username

    def to_representation(self, order):
        data = super().to_representation(order)
        request = self.context.get("request")
        viewer_id = request.user.id if request else None
        # Przypisany wykonawca widzi zlecenie przez OrderDetailView - przy gotówce
        # adres, dane odbiorcy i zdjęcie dopiero po wpłacie prowizji (WU-21)
        if viewer_id and viewer_id == order.contractor_id:
            offer = order.offers.filter(
                status=Offer.Status.ACCEPTED, contractor_id=viewer_id
            ).first()
            if offer is not None and cash_commission_due(order, offer):
                for field in ORDER_HIDDEN_UNTIL_COMMISSION:
                    data[field] = None
        return data

    def get_can_review(self, order):
        """Ocena tylko po P2 = Tak - nie po reklamacji zamkniętej przez konsultanta."""
        if order.status != Order.Status.COMPLETED:
            return False
        if hasattr(order, "accepted_offers"):
            return any(
                visit.p2_answer is True
                for offer in order.accepted_offers
                for visit in offer.active_visits
            )
        return Visit.objects.filter(offer__order=order, p2_answer=True).exists()

    def get_review(self, order):
        if order.status != Order.Status.COMPLETED:
            return None

        review = None
        if hasattr(order, "accepted_offers"):
            for offer in order.accepted_offers:
                for visit in offer.active_visits:
                    try:
                        review = visit.review
                    except Review.DoesNotExist:
                        review = None
                    if review is not None:
                        break
                if review is not None:
                    break
        else:
            review = (
                Review.objects.filter(visit__offer__order=order)
                .exclude(visit__status=Visit.Status.CANCELLED)
                .first()
            )

        if review is None:
            return None
        return {
            "id": review.id,
            "rating": review.rating,
            "comment": review.comment,
            "created_at": review.created_at,
        }


class ContactAttemptSerializer(serializers.ModelSerializer):
    outcome_label = serializers.CharField(source="get_outcome_display", read_only=True)
    consultant_name = serializers.SerializerMethodField()

    class Meta:
        model = ContactAttempt
        fields = [
            "id",
            "outcome",
            "outcome_label",
            "note",
            "consultant_name",
            "created_at",
        ]
        read_only_fields = fields

    def get_consultant_name(self, attempt):
        if attempt.consultant is None:
            return None
        return attempt.consultant.get_full_name().strip() or attempt.consultant.username


class ContactAttemptCreateSerializer(serializers.Serializer):
    outcome = serializers.ChoiceField(choices=ContactAttempt.Outcome.choices)
    note = serializers.CharField(max_length=2000)

    def validate_note(self, value):
        if not value.strip():
            raise serializers.ValidationError("Opisz przebieg próby kontaktu.")
        return value.strip()


class NoResponseOrderSerializer(serializers.ModelSerializer):
    """Wpis kolejki braku odpowiedzi na P1/P2 (WF-12)."""

    category_name = serializers.CharField(source="category.name", read_only=True)
    client_name = serializers.SerializerMethodField()
    client_phone = serializers.CharField(
        source="created_by.phone_number", read_only=True
    )
    waiting_since = serializers.DateTimeField(read_only=True)
    awaiting_step = serializers.SerializerMethodField()
    attempts_count = serializers.IntegerField(read_only=True)
    last_attempt_at = serializers.DateTimeField(read_only=True)

    class Meta:
        model = Order
        fields = [
            "id",
            "category_name",
            "city",
            "channel",
            "client_name",
            "client_phone",
            "recipient_name",
            "recipient_phone",
            "waiting_since",
            "awaiting_step",
            "attempts_count",
            "last_attempt_at",
        ]
        read_only_fields = fields

    def get_client_name(self, order):
        return order.created_by.get_full_name().strip() or order.created_by.username

    def get_awaiting_step(self, order):
        # P2 pada dopiero po P1 = Tak, więc brak P1 oznacza czekanie na P1
        return "P2" if order.last_p1_answer else "P1"


class ConsultantOrderSerializer(OrderDetailSerializer):
    client_name = serializers.SerializerMethodField()
    client_phone = serializers.CharField(
        source="created_by.phone_number", read_only=True
    )
    contractor_phone = serializers.SerializerMethodField()
    offers = serializers.SerializerMethodField()
    contact_attempts = serializers.SerializerMethodField()

    class Meta(OrderDetailSerializer.Meta):
        fields = OrderDetailSerializer.Meta.fields + [
            "client_name",
            "client_phone",
            "contractor_phone",
            "offers",
            "contact_attempts",
        ]
        read_only_fields = fields

    def get_contact_attempts(self, order):
        return ContactAttemptSerializer(order.contact_attempts.all(), many=True).data

    def get_client_name(self, order):
        return order.created_by.get_full_name().strip() or order.created_by.username

    def get_contractor_phone(self, order):
        return order.contractor.phone_number if order.contractor else None

    def get_offers(self, order):
        return [
            {
                "id": offer.pk,
                "contractor_name": offer.contractor.get_full_name().strip()
                or offer.contractor.username,
                "price": str(offer.price),
                "status": offer.get_status_display(),
                "accepted": offer.status == "ACCEPTED",
                "proposed_date": offer.proposed_date,
                "comment": offer.comment,
                "visits": [
                    {
                        "id": visit.pk,
                        "status": visit.get_status_display(),
                        "scheduled_date": visit.scheduled_date,
                        "started_at": visit.started_at,
                        "finished_at": visit.finished_at,
                        "cancel_reason": visit.cancel_reason,
                        "p1_answer": visit.p1_answer,
                        "p2_answer": visit.p2_answer,
                        "p1_answered_at": visit.p1_answered_at,
                        "p2_answered_at": visit.p2_answered_at,
                        "complaint_description": visit.complaint_description,
                        "complaint_photo": (
                            visit.complaint_photo.url if visit.complaint_photo else None
                        ),
                        "resolution": visit.resolution,
                        "resolution_label": visit.get_resolution_display(),
                        "resolution_note": visit.resolution_note,
                        "agreed_amount": (
                            str(visit.agreed_amount) if visit.agreed_amount else None
                        ),
                        "resolved_at": visit.resolved_at,
                    }
                    for visit in offer.visits.all()
                ],
                "payments": payment_rows(offer),
            }
            for offer in order.offers.all()
        ]


class SavedRecipientSerializer(serializers.ModelSerializer):
    class Meta:
        model = SavedRecipient
        fields = [
            "id",
            "name",
            "phone",
            "street",
            "building_number",
            "apartment_number",
            "postal_code",
            "city",
        ]
        read_only_fields = ["id"]
        # Ten sam odbiorca zapisany drugi raz aktualizuje adres (widok), nie daje 400
        validators = []

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Podaj imię i nazwisko odbiorcy.")
        return cleaned
