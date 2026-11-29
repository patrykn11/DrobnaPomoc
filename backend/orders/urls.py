from django.urls import path

from .views import OrderDetailView, OrderListCreateView, ServiceCategoryListView

urlpatterns = [
    path(
        "categories/",
        ServiceCategoryListView.as_view(),
        name="service-category-list",
    ),
    path("orders/", OrderListCreateView.as_view(), name="order-list-create"),
    path("orders/<int:pk>/", OrderDetailView.as_view(), name="order-detail"),
]
