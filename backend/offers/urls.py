from django.urls import path

from .views import OpenOrdersView

urlpatterns = [
    path("offers/open-orders/", OpenOrdersView.as_view(), name="open-orders"),
]
