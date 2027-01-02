from django.urls import path

from .views import (
    AdminServiceCategoryDetailView,
    AdminServiceCategoryListCreateView,
    CancelOrderView,
    ConsultantOrderDetailView,
    ConsultantOrderListView,
    ContactAttemptCreateView,
    NoResponseQueueView,
    OrderDetailView,
    OrderListCreateView,
    PhoneOrderListCreateView,
    SavedRecipientDetailView,
    SavedRecipientListCreateView,
    ServiceCategoryListView,
)

urlpatterns = [
    path(
        "admin/categories/",
        AdminServiceCategoryListCreateView.as_view(),
        name="admin-category-list",
    ),
    path(
        "admin/categories/<int:pk>/",
        AdminServiceCategoryDetailView.as_view(),
        name="admin-category-detail",
    ),
    path(
        "consultant/orders/",
        ConsultantOrderListView.as_view(),
        name="consultant-order-list",
    ),
    path(
        "consultant/orders/<int:pk>/",
        ConsultantOrderDetailView.as_view(),
        name="consultant-order-detail",
    ),
    path(
        "consultant/orders/<int:pk>/contact-attempts/",
        ContactAttemptCreateView.as_view(),
        name="consultant-contact-attempt",
    ),
    path(
        "consultant/no-response/",
        NoResponseQueueView.as_view(),
        name="consultant-no-response",
    ),
    path(
        "categories/",
        ServiceCategoryListView.as_view(),
        name="service-category-list",
    ),
    path("orders/", OrderListCreateView.as_view(), name="order-list-create"),
    path(
        "orders/phone/",
        PhoneOrderListCreateView.as_view(),
        name="phone-order-list-create",
    ),
    path("orders/<int:pk>/", OrderDetailView.as_view(), name="order-detail"),
    path("orders/<int:pk>/cancel/", CancelOrderView.as_view(), name="order-cancel"),
    path(
        "recipients/",
        SavedRecipientListCreateView.as_view(),
        name="saved-recipient-list",
    ),
    path(
        "recipients/<int:pk>/",
        SavedRecipientDetailView.as_view(),
        name="saved-recipient-detail",
    ),
]
