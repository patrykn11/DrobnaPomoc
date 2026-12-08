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
    # TODO: udostępnić pole channel (PHONE) dopiero po dodaniu roli konsultanta.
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

    Widoczne wyłącznie dla autora zlecenia i (po akceptacji oferty) wybranego
    wykonawcy - pilnuje tego queryset w OrderDetailView.
    """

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
