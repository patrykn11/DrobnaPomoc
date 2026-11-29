from rest_framework.generics import ListAPIView
from rest_framework.permissions import IsAuthenticated

from .models import ServiceCategory
from .serializers import ServiceCategorySerializer


class ServiceCategoryListView(ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ServiceCategorySerializer

    def get_queryset(self):
        return ServiceCategory.objects.filter(is_active=True)
