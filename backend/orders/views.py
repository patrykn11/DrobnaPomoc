from datetime import timedelta

from django.conf import settings
from django.db.models import Count, OuterRef, Prefetch, Q, Subquery
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.generics import ListAPIView, RetrieveAPIView
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Role
from accounts.permissions import IsAdmin, IsConsultant
from offers.models import Offer, Visit

from . import services
from .models import ContactAttempt, Order, SavedRecipient, ServiceCategory
from .serializers import (
    AdminServiceCategorySerializer,
    ConsultantOrderSerializer,
    ContactAttemptCreateSerializer,
    ContactAttemptSerializer,
    NoResponseOrderSerializer,
    OrderCreateSerializer,
    OrderDetailSerializer,
    OrderListSerializer,
    PhoneOrderCreateSerializer,
    SavedRecipientSerializer,
    ServiceCategorySerializer,
)


def with_active_review(queryset):
    """Prefetchuje ocenę aktywnej wizyty, żeby uniknąć N+1 na listach."""
    return queryset.prefetch_related(
        Prefetch(
            "offers",
            queryset=Offer.objects.filter(
                status=Offer.Status.ACCEPTED
            ).prefetch_related(
                Prefetch(
                    "visits",
                    queryset=Visit.objects.exclude(
                        status=Visit.Status.CANCELLED
                    ).select_related("review"),
                    to_attr="active_visits",
                )
            ),
            to_attr="accepted_offers",
        )
    )


class ServiceCategoryListView(ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ServiceCategorySerializer

    def get_queryset(self):
        return ServiceCategory.objects.filter(is_active=True)


class AdminServiceCategoryListCreateView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        categories = ServiceCategory.objects.all()
        return Response(AdminServiceCategorySerializer(categories, many=True).data)

    def post(self, request):
        serializer = AdminServiceCategorySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class AdminServiceCategoryDetailView(APIView):
    permission_classes = [IsAdmin]

    def patch(self, request, pk):
        category = get_object_or_404(ServiceCategory, pk=pk)
        serializer = AdminServiceCategorySerializer(
            instance=category, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class OrderListCreateView(APIView):
    # TODO: uprawnienia ról (zleceniodawca / konsultant)
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        orders = (
            Order.objects.filter(
                created_by=request.user,
                channel=Order.Channel.WEB,
            )
            .select_related("category")
            .annotate(
                offers_count=Count(
                    "offers",
                    filter=~Q(offers__status=Offer.Status.WITHDRAWN),
                )
            )
            .order_by("-created_at")
        )
        return Response(OrderListSerializer(orders, many=True).data)

    def post(self, request):
        serializer = OrderCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        order = services.create_order(user=request.user, **serializer.validated_data)
        return Response(
            OrderDetailSerializer(order, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class PhoneOrderListCreateView(APIView):
    permission_classes = [IsConsultant]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        orders = with_active_review(
            Order.objects.filter(
                channel=Order.Channel.PHONE,
            ).select_related("category", "contractor")
        )
        return Response(
            OrderDetailSerializer(
                orders,
                many=True,
                context={"request": request},
            ).data
        )

    def post(self, request):
        serializer = PhoneOrderCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        order = services.create_order(
            user=request.user,
            channel=Order.Channel.PHONE,
            **serializer.validated_data,
        )
        return Response(
            OrderDetailSerializer(order, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class OrderDetailView(RetrieveAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = OrderDetailSerializer

    def get_queryset(self):
        # Cudze zlecenie zwraca 404, żeby nie ujawniać jego istnienia ani adresu
        user = self.request.user
        if user.has_role(Role.Code.CONSULTANT):
            visible_orders = Q(created_by=user) | Q(channel=Order.Channel.PHONE)
        else:
            visible_orders = Q(
                created_by=user,
                channel=Order.Channel.WEB,
            )

        return with_active_review(
            Order.objects.filter(visible_orders | Q(contractor=user)).select_related(
                "category", "contractor"
            )
        )


class CancelOrderView(APIView):
    # TODO: uprawnienia ról (zleceniodawca / konsultant)
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        order = services.cancel_order(order_id=pk, user=request.user)
        return Response(OrderDetailSerializer(order, context={"request": request}).data)


class ConsultantOrderListView(ListAPIView):
    permission_classes = [IsConsultant]
    serializer_class = OrderListSerializer

    def get_queryset(self):
        from rest_framework.exceptions import ValidationError

        orders = Order.objects.select_related("category").annotate(
            offers_count=Count(
                "offers", filter=~Q(offers__status=Offer.Status.WITHDRAWN)
            )
        )
        group = self.request.query_params.get("group", "all")
        if group == "active":
            return orders.exclude(
                status__in=[Order.Status.COMPLETED, Order.Status.CANCELLED]
            )
        if group == "completed":
            return orders.filter(status=Order.Status.COMPLETED)
        if group == "cancelled":
            return orders.filter(status=Order.Status.CANCELLED)
        if group != "all":
            raise ValidationError({"group": "Nieprawidłowy filtr zleceń."})
        return orders


class ConsultantOrderDetailView(RetrieveAPIView):
    permission_classes = [IsConsultant]
    serializer_class = ConsultantOrderSerializer
    queryset = Order.objects.select_related(
        "category", "created_by", "contractor"
    ).prefetch_related(
        "offers__contractor",
        "offers__visits",
        "offers__payments",
        "contact_attempts__consultant",
    )


class NoResponseQueueView(ListAPIView):
    """Zlecenia bez odpowiedzi na P1/P2 dłużej niż ACCEPTANCE_TIMEOUT_HOURS (WF-12).

    Liczone przy odczycie, bez zadań w tle: brak odpowiedzi nie zamyka zlecenia.
    """

    permission_classes = [IsConsultant]
    serializer_class = NoResponseOrderSerializer

    def get_queryset(self):
        deadline = timezone.now() - timedelta(hours=settings.ACCEPTANCE_TIMEOUT_HOURS)
        last_visit = Visit.objects.filter(
            offer__order=OuterRef("pk"), status=Visit.Status.COMPLETED
        ).order_by("-finished_at")
        attempts = ContactAttempt.objects.filter(order=OuterRef("pk")).order_by(
            "-created_at"
        )
        return (
            Order.objects.filter(status=Order.Status.AWAITING_ACCEPTANCE)
            .select_related("category", "created_by")
            .annotate(
                waiting_since=Subquery(last_visit.values("finished_at")[:1]),
                last_p1_answer=Subquery(last_visit.values("p1_answer")[:1]),
                last_attempt_at=Subquery(attempts.values("created_at")[:1]),
                attempts_count=Count("contact_attempts"),
            )
            .filter(waiting_since__lte=deadline)
            .order_by("waiting_since")
        )


class ContactAttemptCreateView(APIView):
    permission_classes = [IsConsultant]

    def post(self, request, pk):
        serializer = ContactAttemptCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        attempt = services.record_contact_attempt(
            order_id=pk, user=request.user, **serializer.validated_data
        )
        return Response(
            ContactAttemptSerializer(attempt).data, status=status.HTTP_201_CREATED
        )


class SavedRecipientListCreateView(APIView):
    """Zapisani odbiorcy zleceniodawcy zdalnego (WU-16, WF-07)."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        recipients = SavedRecipient.objects.filter(owner=request.user)
        return Response(SavedRecipientSerializer(recipients, many=True).data)

    def post(self, request):
        serializer = SavedRecipientSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        # Brak numeru lokalu = brak lokalu; nie zostawiamy numeru z poprzedniego adresu
        data = {"apartment_number": "", **serializer.validated_data}
        # Ten sam odbiorca (imię + telefon) - aktualizujemy adres zamiast duplikatu
        recipient, created = SavedRecipient.objects.update_or_create(
            owner=request.user,
            name=data["name"],
            phone=data["phone"],
            defaults=data,
        )
        return Response(
            SavedRecipientSerializer(recipient).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class SavedRecipientDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        get_object_or_404(SavedRecipient, pk=pk, owner=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
