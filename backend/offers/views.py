from django.db.models import Exists, OuterRef, Q, Subquery
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import ListAPIView, RetrieveAPIView
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsConsultant, IsContractor
from orders.models import Order

from . import services
from .models import Offer, Visit
from .serializers import (
    AcceptOfferSerializer,
    CancelVisitSerializer,
    ConfirmVisitSerializer,
    MyOfferSerializer,
    OfferCreateSerializer,
    OfferSerializer,
    OpenOrderSerializer,
    ResolveIssueSerializer,
    ReviewCreateSerializer,
    VisitSerializer,
)


def with_active_visit_id(offers):
    """Dokleja id najnowszej nieanulowanej wizyty jednym zapytaniem.

    Po zleceniu poprawki oferta ma kilka wizyt - liczy się najnowsza.
    """
    active_visits = (
        Visit.objects.filter(offer=OuterRef("pk"))
        .exclude(status=Visit.Status.CANCELLED)
        .order_by("-created_at")
    )
    return offers.annotate(active_visit_id=Subquery(active_visits.values("id")[:1]))


class OpenOrdersView(ListAPIView):
    # TODO: filtrować po kategoriach i obszarze wykonawcy (ContractorProfile)
    permission_classes = [IsContractor]
    serializer_class = OpenOrderSerializer

    def get_queryset(self):
        # Zlecenia z aktywną ofertą wykonawcy są w /api/offers/my/
        my_active_offer = Offer.objects.filter(
            order=OuterRef("pk"), contractor=self.request.user
        ).exclude(status=Offer.Status.WITHDRAWN)
        return (
            Order.objects.filter(status__in=Order.OFFERABLE_STATUSES)
            .exclude(created_by=self.request.user)
            .exclude(Exists(my_active_offer))
            .select_related("category")
            .order_by("-created_at")
        )


class MyOffersView(ListAPIView):
    permission_classes = [IsContractor]
    serializer_class = MyOfferSerializer

    def get_queryset(self):
        offers = Offer.objects.filter(contractor=self.request.user).select_related(
            "order__category", "contractor"
        )
        return with_active_visit_id(offers)


class OrderOffersView(APIView):
    # GET to widok zleceniodawcy (autora pilnuje sama metoda),
    # POST składa ofertę - tylko zweryfikowany wykonawca
    def get_permissions(self):
        if self.request.method == "POST":
            return [IsContractor()]
        return [IsAuthenticated()]

    def get(self, request, order_id):
        order = get_object_or_404(Order, pk=order_id)
        if not order.is_managed_by(request.user):
            raise PermissionDenied(
                "Oferty widzi tylko autor zlecenia "
                "lub konsultant przy zleceniu telefonicznym."
            )

        offers = Offer.objects.filter(order=order).select_related("contractor")
        return Response(OfferSerializer(with_active_visit_id(offers), many=True).data)

    def post(self, request, order_id):
        serializer = OfferCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        offer = services.submit_offer(
            order_id=order_id, contractor=request.user, **serializer.validated_data
        )
        return Response(OfferSerializer(offer).data, status=status.HTTP_201_CREATED)


class WithdrawOfferView(APIView):
    permission_classes = [IsContractor]

    def post(self, request, pk):
        offer = services.withdraw_offer(offer_id=pk, user=request.user)
        return Response(OfferSerializer(offer).data)


class AcceptOfferView(APIView):
    # TODO: uprawnienia ról (zleceniodawca)
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        serializer = AcceptOfferSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        visit = services.accept_offer(
            offer_id=pk,
            user=request.user,
            payment_method=serializer.validated_data["payment_method"],
        )
        offer = visit.offer
        offer.active_visit_id = visit.id
        return Response({"offer": OfferSerializer(offer).data, "visit_id": visit.id})


class StartVisitView(APIView):
    permission_classes = [IsContractor]

    def post(self, request, pk):
        visit = services.start_visit(visit_id=pk, user=request.user)
        return Response(VisitSerializer(visit, context={"request": request}).data)


class PayCashCommissionView(APIView):
    permission_classes = [IsContractor]

    def post(self, request, pk):
        visit = services.pay_cash_commission(visit_id=pk, user=request.user)
        return Response(VisitSerializer(visit, context={"request": request}).data)


class CancelVisitView(APIView):
    # SC-01 zgłasza zleceniodawca/konsultant, SC-02 wykonawca - sprawdza serwis
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        serializer = CancelVisitSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        visit = services.cancel_visit(
            visit_id=pk, user=request.user, **serializer.validated_data
        )
        return Response(VisitSerializer(visit, context={"request": request}).data)


class FinishVisitView(APIView):
    permission_classes = [IsContractor]

    def post(self, request, pk):
        visit = services.finish_visit(visit_id=pk, user=request.user)
        return Response(VisitSerializer(visit, context={"request": request}).data)


class ConfirmVisitView(APIView):
    # Zleceniodawcę albo konsultanta (zlecenie telefoniczne) sprawdza serwis
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request, pk):
        serializer = ConfirmVisitSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        visit = services.confirm_visit(
            visit_id=pk, user=request.user, **serializer.validated_data
        )
        return Response(VisitSerializer(visit, context={"request": request}).data)


class ReviewVisitView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        serializer = ReviewCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        visit = services.review_visit(
            visit_id=pk, user=request.user, **serializer.validated_data
        )
        return Response(
            VisitSerializer(visit, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class ResolveOrderIssueView(APIView):
    permission_classes = [IsConsultant]

    def post(self, request, pk):
        serializer = ResolveIssueSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        order = services.resolve_order_issue(
            order_id=pk, user=request.user, **serializer.validated_data
        )
        return Response({"id": order.id, "status": order.status})


class VisitDetailView(RetrieveAPIView):
    # Konsultant widzi wizyty zleceń telefonicznych, żeby podyktować kod (WU-27)
    permission_classes = [IsAuthenticated]
    serializer_class = VisitSerializer

    def get_queryset(self):
        # Obcy użytkownik dostaje 404, żeby nie zdradzać, że wizyta istnieje
        user = self.request.user
        return Visit.objects.filter(
            Order.managed_by_q(user, prefix="offer__order__")
            | Q(offer__contractor=user)
        ).select_related("offer__order__category", "offer__contractor", "review")
