from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from . import services
from .models import ContractorProfile, PlatformSettings, User
from .permissions import IsAdmin, IsContractor, IsNotBlocked
from .serializers import (
    AdminUserRolesSerializer,
    AdminUserSerializer,
    BlockUserSerializer,
    ChangePasswordSerializer,
    ContractorProfileUpdateSerializer,
    DeleteAccountSerializer,
    LoginSerializer,
    PlatformSettingsSerializer,
    RegisterSerializer,
    UserSerializer,
    UserUpdateSerializer,
)


class UserProfileView(APIView):
    # Zablokowany użytkownik może pobrać swój profil (powód blokady - UC-09),
    # ale nie może usunąć konta ani wykonywać innych akcji.
    def get_permissions(self):
        if self.request.method == "GET":
            return [IsAuthenticated()]
        return [IsAuthenticated(), IsNotBlocked()]

    def get(self, request):
        user = request.user

        user_data = UserSerializer(user).data

        user_data["id"] = user.id

        return Response(user_data, status=200)

    def delete(self, request):
        # Hasło chroni przed usunięciem konta z cudzej, otwartej sesji
        serializer = DeleteAccountSerializer(
            data=request.data, context={"user": request.user}
        )
        serializer.is_valid(raise_exception=True)
        services.delete_account(user=request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class RegisterView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "register"

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)

        serializer.is_valid(raise_exception=True)

        serializer.save()

        return Response(serializer.data, status=status.HTTP_201_CREATED)


class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request):
        serializer = LoginSerializer(data=request.data)

        serializer.is_valid(raise_exception=True)

        user = serializer.validated_data["user"]

        refresh = RefreshToken.for_user(user)

        return Response(
            {"access": str(refresh.access_token), "refresh": str(refresh)}, status=200
        )


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        refresh_token = request.data.get("refresh")
        if not refresh_token:
            return Response(
                {"refresh": "To pole jest wymagane."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            RefreshToken(refresh_token).blacklist()
        except TokenError:
            return Response(
                {"refresh": "Token jest nieprawidłowy lub wygasł."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(status=status.HTTP_204_NO_CONTENT)


class ChangePasswordView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "change_password"

    def post(self, request):
        serializer = ChangePasswordSerializer(
            data=request.data, context={"user": request.user}
        )

        serializer.is_valid(raise_exception=True)

        user = request.user
        user.set_password(serializer.validated_data["new_password"])
        user.save()

        return Response({"message": "Hasło zostało zmienione."}, status=200)


class UserUpdateView(APIView):
    def patch(self, request):
        serializer = UserUpdateSerializer(
            instance=request.user, data=request.data, partial=True
        )

        serializer.is_valid(raise_exception=True)

        serializer.save()

        return Response(serializer.data)


class ContractorProfileUpdateView(APIView):
    permission_classes = [IsAuthenticated, IsContractor]

    def patch(self, request):

        profile = get_object_or_404(ContractorProfile, user=request.user)

        serializer_profile = ContractorProfileUpdateSerializer(
            instance=profile, data=request.data, partial=True
        )
        serializer_profile.is_valid(raise_exception=True)

        serializer_profile.save()

        return Response(serializer_profile.data)


class AdminPlatformSettingsView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        return Response(PlatformSettingsSerializer(PlatformSettings.load()).data)

    def patch(self, request):
        settings_obj = PlatformSettings.load()
        serializer = PlatformSettingsSerializer(
            instance=settings_obj, data=request.data
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class AdminUserListView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        queryset = (
            User.objects.filter(is_active=True)
            .prefetch_related("roles")
            .order_by("username")
        )
        query = request.query_params.get("q", "").strip()
        if query:
            queryset = queryset.filter(
                Q(username__icontains=query)
                | Q(email__icontains=query)
                | Q(first_name__icontains=query)
                | Q(last_name__icontains=query)
                | Q(phone_number__icontains=query)
            )
        return Response(AdminUserSerializer(queryset, many=True).data)


class AdminUserRolesView(APIView):
    permission_classes = [IsAdmin]

    def patch(self, request, pk):
        serializer = AdminUserRolesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        updated = services.update_staff_roles(
            target_user_id=pk,
            actor=request.user,
            **serializer.validated_data,
        )
        return Response(AdminUserSerializer(updated).data)


class AdminBlockUserView(APIView):
    permission_classes = [IsAdmin]

    def post(self, request, pk):
        serializer = BlockUserSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        updated = services.block_user(
            target_user_id=pk,
            actor=request.user,
            reason=serializer.validated_data["reason"],
        )
        return Response(AdminUserSerializer(updated).data)


class AdminUnblockUserView(APIView):
    permission_classes = [IsAdmin]

    def post(self, request, pk):
        updated = services.unblock_user(target_user_id=pk)
        return Response(AdminUserSerializer(updated).data)
