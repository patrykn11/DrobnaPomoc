from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import ListAPIView, RetrieveAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from orders.models import Order

from . import services
from .models import Offer, Visit
from .serializers import (
    AcceptOfferSerializer,
    OfferCreateSerializer,
    OfferSerializer,
    OpenOrderSerializer,
    VisitSerializer,
)


class OpenOrdersView(ListAPIView):
    # TODO: tylko zweryfikowani wykonawcy z pasującym zakresem usług
    # (ContractorProfile z feat/contractor-verification)
    permission_classes = [IsAuthenticated]
    serializer_class = OpenOrderSerializer

    def get_queryset(self):
        return (
            Order.objects.filter(status=Order.Status.AWAITING_OFFERS)
            .exclude(created_by=self.request.user)
            .select_related("category")
            .order_by("-created_at")
        )


class OrderOffersView(APIView):
    # TODO: uprawnienia ról (zleceniodawca / zweryfikowany wykonawca)
    permission_classes = [IsAuthenticated]

    def get(self, request, order_id):
        order = get_object_or_404(Order, pk=order_id)
        if order.created_by_id != request.user.id:
            raise PermissionDenied("Oferty widzi tylko autor zlecenia.")

        offers = Offer.objects.filter(order=order).select_related("contractor")
        return Response(OfferSerializer(offers, many=True).data)

    def post(self, request, order_id):
        serializer = OfferCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        offer = services.submit_offer(
            order_id=order_id, contractor=request.user, **serializer.validated_data
        )
        return Response(OfferSerializer(offer).data, status=status.HTTP_201_CREATED)


class WithdrawOfferView(APIView):
    permission_classes = [IsAuthenticated]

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
        return Response(
            {"offer": OfferSerializer(visit.offer).data, "visit_id": visit.id}
        )


class VisitDetailView(RetrieveAPIView):
    # TODO: uprawnienia ról; konsultant też powinien widzieć wizytę (WU-27)
    permission_classes = [IsAuthenticated]
    serializer_class = VisitSerializer

    def get_queryset(self):
        # Obcy użytkownik dostaje 404, żeby nie zdradzać, że wizyta istnieje
        user = self.request.user
        return Visit.objects.filter(
            Q(offer__order__created_by=user) | Q(offer__contractor=user)
        ).select_related("offer__order__category", "offer__contractor")
