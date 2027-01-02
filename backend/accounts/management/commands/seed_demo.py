"""Dane do lokalnego demo: konta w każdej roli, pytania weryfikacyjne, zlecenia i oferty.

Tylko do pracy lokalnej i prezentacji. Komendę można uruchomić wielokrotnie -
istniejące dane są pomijane poza uzupełnieniem brakujących telefonów, nic nie jest kasowane.
"""

from datetime import timedelta
from decimal import Decimal

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from accounts.models import ContractorProfile, Role, User
from contractor_verification.models import ContractorApplication, VerificationQuestion
from offers.services import accept_offer, submit_offer
from orders.models import Order, ServiceCategory
from orders.services import create_order

PASSWORD = "Demo1234!"

PHONE_NUMBERS = {
    "anna": "+48500000001",
    "jan": "+48500000002",
    "marek": "+48500000003",
    "piotr": "+48500000004",
    "konsultant": "+48500000005",
    "admin": "+48500000006",
}

USERS = [
    # (login, imię, nazwisko, role poza "client", opis)
    ("anna", "Anna", "Kowalska", [], "zleceniodawca"),
    ("jan", "Jan", "Nowak", [Role.Code.CONTRACTOR], "zweryfikowany wykonawca"),
    (
        "marek",
        "Marek",
        "Lewandowski",
        [Role.Code.CONTRACTOR],
        "zweryfikowany wykonawca",
    ),
    ("piotr", "Piotr", "Wiśniewski", [], "kandydat na wykonawcę (bez weryfikacji)"),
    ("konsultant", "Ewa", "Zielińska", [Role.Code.CONSULTANT], "konsultant"),
    ("admin", "Adam", "Kamiński", [Role.Code.ADMIN], "administrator"),
]

CONTRACTORS = {
    "jan": "Drobne naprawy domowe i hydraulika.",
    "marek": "Hydraulik z 10-letnim doświadczeniem.",
}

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
    help = "Tworzy dane do lokalnego demo (konta, pytania weryfikacyjne, zlecenia, oferty)."

    @transaction.atomic
    def handle(self, *args, **options):
        users = {
            login: self.ensure_user(login, first_name, last_name, extra_roles)
            for login, first_name, last_name, extra_roles, _ in USERS
        }
        for login, description in CONTRACTORS.items():
            self.ensure_contractor(
                users[login], description=description, consultant=users["konsultant"]
            )
        self.ensure_questions(created_by=users["konsultant"])
        self.ensure_orders(users["anna"], jan=users["jan"], marek=users["marek"])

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
                phone_number=PHONE_NUMBERS[login],
            )
        elif not user.phone_number:
            user.phone_number = PHONE_NUMBERS[login]
            user.save(update_fields=["phone_number", "updated_at"])
        for code in extra_roles:
            user.roles.add(Role.objects.get_or_create(code=code)[0])
        return user

    def ensure_contractor(self, user, *, description, consultant):
        ContractorProfile.objects.get_or_create(
            user=user,
            defaults={
                "city": "Warszawa",
                "service_radius_km": 10,
                "description": description,
            },
        )
        # Zatwierdzone zgłoszenie, żeby historia weryfikacji była spójna z rolą
        if not ContractorApplication.objects.filter(contractor=user).exists():
            ContractorApplication.objects.create(
                contractor=user,
                status=ContractorApplication.Status.APPROVED,
                city="Warszawa",
                service_radius_km=10,
                description=description,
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

    def ensure_orders(self, client, *, jan, marek):
        if Order.objects.filter(created_by=client).exists():
            return
        today = timezone.localdate()
        plumbing, _shopping, repairs = (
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
            for category_name, description, days_ahead in ORDERS
        )

        # Hydraulika: dwie oferty do porównania i akceptacji na żywo
        submit_offer(
            order_id=plumbing.id,
            contractor=jan,
            price=Decimal("150.00"),
            proposed_date=today + timedelta(days=3),
            comment="Wymienię uszczelkę, mam części ze sobą.",
        )
        submit_offer(
            order_id=plumbing.id,
            contractor=marek,
            price=Decimal("120.00"),
            proposed_date=today + timedelta(days=4),
        )

        # Zakupy: bez ofert - Jan składa ofertę na żywo

        # Drobne naprawy: zaakceptowana oferta i zaplanowana wizyta z kodem
        offer = submit_offer(
            order_id=repairs.id,
            contractor=jan,
            price=Decimal("200.00"),
            proposed_date=today + timedelta(days=1),
        )
        accept_offer(
            offer_id=offer.id, user=client, payment_method=Order.PaymentMethod.CASH
        )
