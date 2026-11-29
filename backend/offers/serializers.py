from rest_framework import serializers

from orders.models import Order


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
