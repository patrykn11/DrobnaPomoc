from rest_framework.permissions import BasePermission

from .models import Role

BLOCKED_ACCOUNT_MESSAGE = (
    "Twoje konto zostało zablokowane. Skontaktuj się z konsultantem."
)


class IsNotBlocked(BasePermission):
    message = BLOCKED_ACCOUNT_MESSAGE

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and not getattr(request.user, "is_blocked", False)
        )


class HasRole(BasePermission):
    role_code = None

    def has_permission(self, request, view):
        if not request.user.is_authenticated:
            return False
        if getattr(request.user, "is_blocked", False):
            self.message = BLOCKED_ACCOUNT_MESSAGE
            return False
        return request.user.has_role(self.role_code)


class IsClient(HasRole):
    message = "Ta funkcja jest dostępna tylko dla zleceniodawców."
    role_code = Role.Code.CLIENT


class IsContractor(HasRole):
    message = "Ta funkcja jest dostępna tylko dla wykonawców."
    role_code = Role.Code.CONTRACTOR


class IsConsultant(HasRole):
    message = "Ta funkcja jest dostępna tylko dla konsultantów."
    role_code = Role.Code.CONSULTANT


class IsAdmin(HasRole):
    message = "Ta funkcja jest dostępna tylko dla administratorów."
    role_code = Role.Code.ADMIN
