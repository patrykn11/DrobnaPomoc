from rest_framework.generics import ListAPIView
from rest_framework.permissions import IsAuthenticated

from orders.models import Order

from .serializers import OpenOrderSerializer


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
