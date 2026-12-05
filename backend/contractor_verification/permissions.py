from rest_framework.permissions import BasePermission

from accounts.models import Role
from accounts.permissions import IsConsultant


class IsApprovedContractor(BasePermission):
    message = "Profil wykonawcy nie został zaakceptowany."

    def has_permission(self, request, view):
        if not request.user.is_authenticated:
            return False

        return request.user.has_role(Role.Code.CONTRACTOR)


IsContractor = IsApprovedContractor

__all__ = ["IsApprovedContractor", "IsConsultant", "IsContractor"]
