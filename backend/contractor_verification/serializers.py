from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from accounts.models import ContractorProfile, Role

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

    def validate(self, attrs):
        contractor = self.context["request"].user
        applications = ContractorApplication.objects.filter(contractor=contractor)
        if applications.filter(status=ContractorApplication.Status.APPROVED).exists():
            raise serializers.ValidationError(
                "Twój profil wykonawcy został już zaakceptowany."
            )
        if applications.filter(status=ContractorApplication.Status.PENDING).exists():
            raise serializers.ValidationError(
                "Masz już zgłoszenie oczekujące na weryfikację."
            )
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        contractor = self.context["request"].user
        answers = validated_data.pop("answers")
        application = ContractorApplication.objects.create(
            contractor=contractor, **validated_data
        )
        VerificationAnswer.objects.bulk_create(
            [
                VerificationAnswer(
                    application=application,
                    question=item["question"],
                    question_text=item["question"].text,
                    answer=item["answer"],
                )
                for item in answers
            ]
        )
        return application


class ReviewApplicationSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContractorApplication
        fields = ["status", "review_note"]

    def validate_status(self, value):
        if value not in {
            ContractorApplication.Status.APPROVED,
            ContractorApplication.Status.REJECTED,
        }:
            raise serializers.ValidationError("Wybierz decyzję approved albo rejected.")
        return value

    def validate(self, attrs):
        if self.instance.status == ContractorApplication.Status.REVOKED:
            if attrs.get("status") != ContractorApplication.Status.APPROVED:
                raise serializers.ValidationError(
                    "Cofnięte zgłoszenie można jedynie ponownie zaakceptować."
                )
            if (
                ContractorApplication.objects.filter(
                    contractor=self.instance.contractor,
                    status__in=[
                        ContractorApplication.Status.PENDING,
                        ContractorApplication.Status.APPROVED,
                    ],
                )
                .exclude(pk=self.instance.pk)
                .exists()
            ):
                raise serializers.ValidationError(
                    "Użytkownik ma inne aktywne zgłoszenie. Rozpatrz je zamiast przywracać stare."
                )
        elif self.instance.status != ContractorApplication.Status.PENDING:
            raise serializers.ValidationError("To zgłoszenie zostało już rozpatrzone.")
        return attrs

    def update(self, instance, validated_data):
        instance.status = validated_data["status"]
        instance.review_note = validated_data.get("review_note", "")
        instance.reviewed_by = self.context["request"].user
        instance.reviewed_at = timezone.now()
        instance.save(
            update_fields=["status", "review_note", "reviewed_by", "reviewed_at"]
        )
        if instance.status == ContractorApplication.Status.APPROVED:
            profile, _ = ContractorProfile.objects.get_or_create(
                user=instance.contractor
            )
            # Older applications may predate the structured profile fields.
            if instance.city:
                profile.city = instance.city
            if instance.service_radius_km is not None:
                profile.service_radius_km = instance.service_radius_km
            if instance.description:
                profile.description = instance.description
            profile.save()
            instance.contractor.roles.add(
                Role.objects.get_or_create(code=Role.Code.CONTRACTOR)[0]
            )
        return instance


class RevokeApplicationSerializer(serializers.Serializer):
    revocation_note = serializers.CharField(max_length=5000)

    def validate(self, attrs):
        if self.instance.status != ContractorApplication.Status.APPROVED:
            raise serializers.ValidationError(
                "Można cofnąć tylko zatwierdzone zgłoszenie."
            )
        return attrs

    def update(self, instance, validated_data):
        instance.status = ContractorApplication.Status.REVOKED
        instance.revoked_at = timezone.now()
        instance.revoked_by = self.context["request"].user
        instance.revocation_note = validated_data["revocation_note"]
        instance.save(
            update_fields=["status", "revoked_at", "revoked_by", "revocation_note"]
        )
        if not ContractorApplication.objects.filter(
            contractor=instance.contractor, status=ContractorApplication.Status.APPROVED
        ).exists():
            instance.contractor.roles.remove(
                *Role.objects.filter(code=Role.Code.CONTRACTOR)
            )
        return instance
