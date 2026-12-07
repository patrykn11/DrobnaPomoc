from decimal import Decimal

import django.core.validators
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("orders", "0004_remove_order_order_recipient_consent_required_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="order",
            name="quoted_price",
            field=models.DecimalField(
                blank=True,
                decimal_places=2,
                max_digits=10,
                null=True,
                validators=[
                    django.core.validators.MinValueValidator(Decimal("0.00"))
                ],
                verbose_name="Cena ustalona telefonicznie (zł)",
            ),
        ),
    ]
