# DrobnaPomoc.pl

Platforma łącząca osoby potrzebujące drobnej pomocy (naprawy, zakupy, sprzątanie) z zweryfikowanymi wykonawcami. Backend: Django + DRF, frontend: React + Vite, baza: PostgreSQL 15.

## Uruchomienie przez Docker

Obrazy backendu i frontendu buduje GitHub Actions po każdym merge'u do `main` i publikuje w GitHub Container Registry. Dzięki temu każdy w zespole ma te same wersje Pythona, Node'a i paczek. Kod jest montowany z dysku, więc zmiany widać od razu (hot reload).

### Pierwsze uruchomienie

```bash
docker compose pull
docker compose up -V
```

- Aplikacja: http://localhost:5173
- API: http://localhost:8000/api/

Backend sam wykonuje migracje przy starcie.

Dane demo (konta `anna`, `jan`, `marek`, `piotr`, `konsultant`, `admin` i przykładowe zlecenia):

```bash
docker compose exec backend python manage.py seed_demo
```

### Po zmianach w `main`

```bash
git pull
docker compose pull
docker compose up -V
```

Flaga `-V` odtwarza wolumen z `node_modules`. Bez niej frontend zostałby ze starymi paczkami po aktualizacji obrazu.

### Kiedy budować lokalnie

Jeśli zmieniasz `Dockerfile`, `pyproject.toml`/`uv.lock` albo `package.json`/`package-lock.json` i chcesz to sprawdzić przed merge'em:

```bash
docker compose up --build -V
```

Po merge'u do `main` GitHub zbuduje nowe obrazy i reszta zespołu pobierze je przez `docker compose pull`.
