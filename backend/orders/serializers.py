from decimal import Decimal

from rest_framework import serializers

from offers.models import Review, Visit

from .models import Order, ServiceCategory


class ServiceCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = ServiceCategory
        fields = ["id", "name", "min_price", "max_price"]
        read_only_fields = fields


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
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_contractor_name(self, order):
        if order.contractor is None:
            return None
        return order.contractor.get_full_name().strip() or order.contractor.username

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
