from rest_framework import serializers

from orders.models import ServiceCategory

from . import services
from .models import ContractorApplication, VerificationAnswer, VerificationQuestion


class VerificationQuestionSerializer(serializers.ModelSerializer):
    class Meta:
        model = VerificationQuestion
        fields = ["id", "text", "is_required", "is_active", "order", "created_at"]
        read_only_fields = ["id", "is_active", "created_at"]


class AnswerInputSerializer(serializers.Serializer):
    question = serializers.PrimaryKeyRelatedField(
        queryset=VerificationQuestion.objects.filter(is_active=True)
    )
    answer = serializers.CharField(allow_blank=False, trim_whitespace=True)


class VerificationAnswerSerializer(serializers.ModelSerializer):
    question = serializers.IntegerField(source="question_id", read_only=True)

    class Meta:
        model = VerificationAnswer
        fields = ["id", "question", "question_text", "answer"]
        read_only_fields = fields


class ContractorApplicationSerializer(serializers.ModelSerializer):
    contractor_name = serializers.CharField(
        source="contractor.get_full_name", read_only=True
    )
    contractor_email = serializers.EmailField(source="contractor.email", read_only=True)
    answers = VerificationAnswerSerializer(many=True, read_only=True)
    reviewed_by = serializers.CharField(
        source="reviewed_by.get_full_name", read_only=True, allow_null=True
    )

    revoked_by = serializers.CharField(
        source="revoked_by.get_full_name", read_only=True, allow_null=True
    )

    class Meta:
        model = ContractorApplication
        fields = [
            "id",
            "contractor",
            "contractor_name",
            "contractor_email",
            "status",
            "answers",
            "city",
            "service_radius_km",
            "description",
            "service_categories",
            "reviewed_by",
            "review_note",
            "submitted_at",
            "reviewed_at",
            "revoked_at",
            "revoked_by",
            "revocation_note",
        ]
        read_only_fields = fields


class SubmitApplicationSerializer(serializers.Serializer):
    service_categories = serializers.PrimaryKeyRelatedField(
        queryset=ServiceCategory.objects.filter(is_active=True),
        many=True,
        required=True,
        allow_empty=False,
    )

    city = serializers.CharField(max_length=100)
    service_radius_km = serializers.IntegerField(min_value=1, max_value=2147483647)
    description = serializers.CharField(max_length=5000)
    answers = AnswerInputSerializer(many=True)

    def validate_answers(self, answers):
        question_ids = [answer["question"].pk for answer in answers]
        if len(question_ids) != len(set(question_ids)):
            raise serializers.ValidationError(
                "Na każde pytanie można odpowiedzieć tylko raz."
            )

        required_ids = set(
            VerificationQuestion.objects.filter(
                is_active=True, is_required=True
            ).values_list("id", flat=True)
        )
        missing_ids = required_ids - set(question_ids)
        if missing_ids:
            raise serializers.ValidationError(
                "Odpowiedz na wszystkie wymagane pytania."
            )
        return answers

    def create(self, validated_data):
        return services.submit_application(
            contractor=self.context["request"].user, **validated_data
        )


class ReviewApplicationSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContractorApplication
        fields = ["status", "review_note"]
        extra_kwargs = {"status": {"required": True}}

    def validate_status(self, value):
        if value not in {
            ContractorApplication.Status.APPROVED,
            ContractorApplication.Status.REJECTED,
        }:
            raise serializers.ValidationError("Wybierz decyzję APPROVED albo REJECTED.")
        return value

    def update(self, instance, validated_data):
        return services.review_application(
            application=instance,
            consultant=self.context["request"].user,
            **validated_data,
        )


class RevokeApplicationSerializer(serializers.Serializer):
    revocation_note = serializers.CharField(max_length=5000)

    def update(self, instance, validated_data):
        return services.revoke_application(
            application=instance,
            consultant=self.context["request"].user,
            **validated_data,
        )
