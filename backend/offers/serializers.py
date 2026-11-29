from django.utils import timezone
from rest_framework import serializers

from orders.models import Order

from .models import Offer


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
        ]
        read_only_fields = fields

    def get_contractor_name(self, offer):
        return offer.contractor.get_full_name()


class AcceptOfferSerializer(serializers.Serializer):
    payment_method = serializers.ChoiceField(choices=Order.PaymentMethod.choices)
