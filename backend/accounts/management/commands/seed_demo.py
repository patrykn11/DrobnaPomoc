"""Dane do lokalnego demo: konta w każdej roli, pytania weryfikacyjne i zlecenia.

Tylko do pracy lokalnej i prezentacji. Komendę można uruchomić wielokrotnie -
istniejące dane są pomijane, nic nie jest kasowane.
"""

from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from accounts.models import ContractorProfile, Role, User
from contractor_verification.models import ContractorApplication, VerificationQuestion
from orders.models import Order, ServiceCategory
from orders.services import create_order

PASSWORD = "Demo1234!"

USERS = [
    # (login, imię, nazwisko, role poza "client", opis)
    ("anna", "Anna", "Kowalska", [], "zleceniodawca"),
    ("jan", "Jan", "Nowak", [Role.Code.CONTRACTOR], "zweryfikowany wykonawca"),
    ("piotr", "Piotr", "Wiśniewski", [], "kandydat na wykonawcę (bez weryfikacji)"),
    ("konsultant", "Ewa", "Zielińska", [Role.Code.CONSULTANT], "konsultant"),
]

QUESTIONS = [
    "Jakie masz doświadczenie w wykonywaniu drobnych usług?",
    "W jakich godzinach możesz przyjmować zlecenia?",
    "Czy masz własne narzędzia potrzebne do pracy?",
]

ORDERS = [
    ("Hydraulika", "Cieknący kran w kuchni, kapie także po zakręceniu.", 3),
    ("Zakupy", "Zakupy spożywcze z listy, ok. 10 produktów, sklep obok bloku.", 2),
    ("Drobne naprawy", "Powieszenie dwóch półek i karnisza w pokoju.", 5),
]


class Command(BaseCommand):
    help = "Tworzy dane do lokalnego demo (konta, pytania weryfikacyjne, zlecenia)."

    @transaction.atomic
    def handle(self, *args, **options):
        users = {
            login: self.ensure_user(login, first_name, last_name, extra_roles)
            for login, first_name, last_name, extra_roles, _ in USERS
        }
        self.ensure_contractor(users["jan"], consultant=users["konsultant"])
        self.ensure_questions(created_by=users["konsultant"])
        self.ensure_orders(users["anna"])

        self.stdout.write(self.style.SUCCESS("\nDane demo gotowe. Hasło do kont:"))
        self.stdout.write(f"  {PASSWORD}")
        for login, *_, description in USERS:
            self.stdout.write(f"  {login:<12} {description}")

    def ensure_user(self, login, first_name, last_name, extra_roles):
        user = User.objects.filter(username=login).first()
        if user is None:
            # create_user nadaje też rolę client (UserManager)
            user = User.objects.create_user(
                username=login,
                email=f"{login}@demo.drobnapomoc.pl",
                password=PASSWORD,
                first_name=first_name,
                last_name=last_name,
            )
        for code in extra_roles:
            user.roles.add(Role.objects.get_or_create(code=code)[0])
        return user

    def ensure_contractor(self, user, *, consultant):
        ContractorProfile.objects.get_or_create(
            user=user,
            defaults={
                "city": "Warszawa",
                "service_radius_km": 10,
                "description": "Drobne naprawy domowe i hydraulika.",
            },
        )
        # Zatwierdzone zgłoszenie, żeby historia weryfikacji była spójna z rolą
        if not ContractorApplication.objects.filter(contractor=user).exists():
            ContractorApplication.objects.create(
                contractor=user,
                status=ContractorApplication.Status.APPROVED,
                city="Warszawa",
                service_radius_km=10,
                description="Drobne naprawy domowe i hydraulika.",
                reviewed_by=consultant,
                reviewed_at=timezone.now(),
                review_note="Konto demo.",
            )

    def ensure_questions(self, *, created_by):
        if VerificationQuestion.objects.exists():
            return
        VerificationQuestion.objects.bulk_create(
            VerificationQuestion(text=text, order=index, created_by=created_by)
            for index, text in enumerate(QUESTIONS)
        )

    def ensure_orders(self, client):
        if Order.objects.filter(created_by=client).exists():
            return
        today = timezone.localdate()
        for category_name, description, days_ahead in ORDERS:
            create_order(
                user=client,
                category=ServiceCategory.objects.get(name=category_name),
                description=description,
                requested_date=today + timedelta(days=days_ahead),
                street="Puławska",
                building_number="15",
                apartment_number="4",
                postal_code="02-515",
                city="Warszawa",
            )
