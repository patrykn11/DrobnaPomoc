from django.utils import timezone
from rest_framework import serializers

from .models import Order, ServiceCategory


class ServiceCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = ServiceCategory
        fields = ["id", "name", "min_price", "max_price"]
        read_only_fields = fields


class OrderCreateSerializer(serializers.ModelSerializer):
    category = serializers.PrimaryKeyRelatedField(
        queryset=ServiceCategory.objects.filter(is_active=True)
    )

    class Meta:
        model = Order
        fields = [
            "category",
            "description",
            "requested_date",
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
        ]

    def validate_requested_date(self, value):
        if value < timezone.localdate():
            raise serializers.ValidationError("Termin nie może być w przeszłości.")
        return value

    def validate(self, attrs):
        recipient_name = attrs.get("recipient_name", "").strip()
        recipient_phone = attrs.get("recipient_phone", "").strip()
        recipient_consent = attrs.get("recipient_consent", False)

        attrs["recipient_name"] = recipient_name
        attrs["recipient_phone"] = recipient_phone

        errors = {}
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
            raise serializers.ValidationError(errors)

        return attrs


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

    class Meta:
        model = Order
        fields = [
            "id",
            "created_by",
            "category",
            "category_name",
            "description",
            "requested_date",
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
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_contractor_name(self, order):
        if order.contractor is None:
            return None
        return order.contractor.get_full_name().strip() or order.contractor.username
