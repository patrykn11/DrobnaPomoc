from decimal import Decimal

from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .models import ContractorProfile, Role, User


class UserSerializer(serializers.ModelSerializer):
    roles = serializers.SlugRelatedField(
        many=True,
        read_only=True,
        slug_field="code",
    )
    is_admin = serializers.SerializerMethodField()
    is_consultant = serializers.SerializerMethodField()
    is_contractor = serializers.SerializerMethodField()

    def get_is_admin(self, user):
        return user.has_role(Role.Code.ADMIN)

    def get_is_contractor(self, user):
        return user.has_role(Role.Code.CONTRACTOR)

    def get_is_consultant(self, user):
        return user.has_role(Role.Code.CONSULTANT)

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "phone_number",
            "roles",
            "is_admin",
            "is_consultant",
            "is_contractor",
            "is_blocked",
            "blocked_reason",
            "created_at",
        ]
        read_only_fields = fields


class UserUpdateSerializer(serializers.ModelSerializer):
    # E-mail służy do logowania, więc tu go nie zmieniamy
    class Meta:
        model = User

        fields = ["first_name", "last_name", "phone_number"]

    def validate(self, attrs):
        for field in ("first_name", "last_name"):
            if field in attrs:
                attrs[field] = attrs[field].strip()
                if not attrs[field]:
                    raise serializers.ValidationError({field: "To pole jest wymagane."})
        return attrs


class DeleteAccountSerializer(serializers.Serializer):
    password = serializers.CharField(write_only=True)

    def validate_password(self, value):
        if not self.context["user"].check_password(value):
            raise serializers.ValidationError("Hasło jest nieprawidłowe.")
        return value


class ContractorProfileUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContractorProfile

        fields = ["description", "city", "service_radius_km"]


class RegisterSerializer(serializers.ModelSerializer):
    first_name = serializers.CharField()
    last_name = serializers.CharField()
    password = serializers.CharField(write_only=True)

    class Meta:
        model = User

        fields = [
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "phone_number",
            "password",
        ]
        read_only_fields = ["id"]

    def create(self, validated_data):
        return User.objects.create_user(**validated_data)

    def validate(self, attrs):
        user = User(
            username=attrs.get("username", ""),
            email=attrs.get("email", ""),
            first_name=attrs.get("first_name", ""),
            last_name=attrs.get("last_name", ""),
            phone_number=attrs.get("phone_number", ""),
        )

        try:
            validate_password(attrs["password"], user=user)
        except DjangoValidationError as error:
            raise serializers.ValidationError(
                {"password": list(error.messages)}
            ) from error

        return attrs


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        username = attrs["username"]
        password = attrs["password"]

        auth_user = authenticate(username=username, password=password)

        if auth_user is None:
            raise serializers.ValidationError(
                "Nieprawidłowa nazwa użytkownika lub hasło."
            )

        attrs["user"] = auth_user

        return attrs


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        user = self.context["user"]

        if not user.check_password(attrs["old_password"]):
            raise serializers.ValidationError(
                {"old_password": "Stare hasło jest nieprawidłowe."}
            )

        if user.check_password(attrs["new_password"]):
            raise serializers.ValidationError(
                {"new_password": "Nowe hasło musi być inne niż stare hasło."}
            )

        try:
            validate_password(attrs["new_password"], user=user)
        except DjangoValidationError as error:
            raise serializers.ValidationError(
                {"new_password": list(error.messages)}
            ) from error

        return attrs


class PlatformSettingsSerializer(serializers.Serializer):
    commission_percent = serializers.DecimalField(
        max_digits=4,
        decimal_places=2,
        min_value=Decimal("0.01"),
        max_value=Decimal("99.00"),
    )

    def to_representation(self, instance):
        percent = (instance.commission_rate * Decimal("100")).quantize(Decimal("0.01"))
        return {"commission_percent": str(percent)}

    def update(self, instance, validated_data):
        instance.commission_rate = validated_data["commission_percent"] / Decimal("100")
        instance.save(update_fields=["commission_rate", "updated_at"])
        return instance


class AdminUserSerializer(serializers.ModelSerializer):
    roles = serializers.SerializerMethodField()

    def get_roles(self, user):
        return [role.code for role in user.roles.all()]

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "phone_number",
            "roles",
            "is_blocked",
            "blocked_reason",
            "blocked_at",
        ]
        read_only_fields = fields


class AdminUserRolesSerializer(serializers.Serializer):
    is_consultant = serializers.BooleanField(required=False)
    is_admin = serializers.BooleanField(required=False)

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError(
                "Wskaż przynajmniej jedną rolę do zmiany."
            )
        return attrs


class BlockUserSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=1000)

    def validate_reason(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Podaj powód blokady konta.")
        return cleaned
