from django.urls import path

from .views import (
    AcceptOfferView,
    CancelVisitView,
    ConfirmVisitView,
    FinishVisitView,
    MyOffersView,
    OpenOrdersView,
    OrderOffersView,
    PayCashCommissionView,
    ResolveOrderIssueView,
    ReviewVisitView,
    StartVisitView,
    VisitDetailView,
    WithdrawOfferView,
)

urlpatterns = [
    path("offers/open-orders/", OpenOrdersView.as_view(), name="open-orders"),
    path("offers/my/", MyOffersView.as_view(), name="my-offers"),
    path(
        "offers/<int:pk>/withdraw/", WithdrawOfferView.as_view(), name="offer-withdraw"
    ),
    path("offers/<int:pk>/accept/", AcceptOfferView.as_view(), name="offer-accept"),
    path(
        "orders/<int:order_id>/offers/", OrderOffersView.as_view(), name="order-offers"
    ),
    path("visits/<int:pk>/", VisitDetailView.as_view(), name="visit-detail"),
    path("visits/<int:pk>/start/", StartVisitView.as_view(), name="visit-start"),
    path(
        "visits/<int:pk>/pay-commission/",
        PayCashCommissionView.as_view(),
        name="visit-pay-commission",
    ),
    path("visits/<int:pk>/finish/", FinishVisitView.as_view(), name="visit-finish"),
    path("visits/<int:pk>/cancel/", CancelVisitView.as_view(), name="visit-cancel"),
    path("visits/<int:pk>/confirm/", ConfirmVisitView.as_view(), name="visit-confirm"),
    path("visits/<int:pk>/review/", ReviewVisitView.as_view(), name="visit-review"),
    path(
        "consultant/orders/<int:pk>/resolve/",
        ResolveOrderIssueView.as_view(),
        name="consultant-order-resolve",
    ),
]
