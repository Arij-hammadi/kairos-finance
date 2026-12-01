"""Synthetic spending histories: normal customers for training, injected fraud for evaluation.

Mirrors the behaviour of the Kairos mock bank (monthly bills, everyday card purchases in the
customer's home area, weekly cash withdrawals) with more variety, so that the model learns
habits rather than one bank's exact templates. Deterministic for a given seed.
"""

from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import numpy as np

from app.transactions.spending import Transaction, spending_features

TIMEZONE = "Africa/Tunis"
ZONE = ZoneInfo(TIMEZONE)
HOME_AREA = ("TUNIS", "LA MARSA", "ARIANA", "LE BARDO", "BEN AROUS")
OTHER_CITIES = ("SOUSSE", "NABEUL", "HAMMAMET", "BIZERTE", "MONASTIR")
# (merchant, min TND, max TND, first hour, last hour)
CATALOGUE: tuple[tuple[str, float, float, int, int], ...] = (
    ("CARREFOUR", 25, 180, 9, 21),
    ("MONOPRIX", 15, 120, 8, 21),
    ("MAGASIN GENERAL", 10, 90, 8, 20),
    ("AZIZA", 5, 40, 8, 22),
    ("CAFE PANORAMA", 4, 18, 8, 23),
    ("PIZZERIA BELLA", 15, 60, 12, 23),
    ("DAR EL JELD", 60, 180, 19, 23),
    ("AGIL", 40, 120, 7, 21),
    ("SHELL", 40, 120, 7, 21),
    ("BOLT", 6, 25, 7, 23),
    ("ZARA", 40, 220, 10, 21),
    ("JUMIA", 25, 250, 9, 23),
    ("PHARMACIE CENTRALE", 8, 90, 9, 20),
    ("PATHE", 12, 45, 14, 23),
    ("MYTEK", 50, 600, 10, 20),
    ("BOULANGERIE", 1, 8, 7, 19),
)
# (merchant, min TND, max TND, day of month)
BILLS: tuple[tuple[str, float, float, int], ...] = (
    ("LANDLORD", 700, 700, 2),
    ("STEG", 45, 110, 10),
    ("SONEDE", 15, 35, 12),
    ("OOREDOO", 35, 35, 5),
    ("NETFLIX", 32, 32, 15),
)
ATTACK_SCENARIOS: tuple[str, ...] = (
    "foreign_card_fraud",
    "card_testing",
    "night_account_drain",
    "inflated_known_merchant",
)
HISTORY_DAYS = 120
WARM_UP_DEBITS = 20


def _at(day: datetime, hour: int, rng: np.random.Generator) -> datetime:
    local = day.replace(hour=hour, minute=int(rng.integers(0, 60)), tzinfo=ZONE)
    return local.astimezone(UTC)


def customer_history(rng: np.random.Generator, end: datetime) -> list[Transaction]:
    """About 120 days of one customer's normal transactions."""
    home = str(rng.choice(HOME_AREA))
    usual = [CATALOGUE[i] for i in rng.choice(len(CATALOGUE), size=10, replace=False)]
    others = [item for item in CATALOGUE if item not in usual]
    bills = [bill for bill in BILLS if bill[0] in ("LANDLORD", "STEG") or rng.random() < 0.6]
    salary = float(rng.uniform(2200, 4800))
    history: list[Transaction] = []

    def add(when: datetime, amount_tnd: float, merchant: str, city: str | None) -> None:
        amount_minor = round(amount_tnd * 10) * 100  # 0.100 TND precision, like real prices
        history.append(
            Transaction(
                id=f"t{len(history)}",
                booked_at=when,
                amount_minor=amount_minor,
                counterparty=merchant,
                city=city,
                country="TN" if city else None,
            )
        )

    start = end - timedelta(days=HISTORY_DAYS)
    for offset in range(HISTORY_DAYS):
        day = (start + timedelta(days=offset)).replace(hour=0, minute=0, second=0, microsecond=0)
        if day.day == 25:
            add(_at(day, 8, rng), salary, "EMPLOYER", None)
        for merchant, low, high, day_of_month in bills:
            if day.day == day_of_month:
                add(
                    _at(day, int(rng.integers(6, 10)), rng), -rng.uniform(low, high), merchant, None
                )
        weekend = day.weekday() >= 5
        for _ in range(int(rng.integers(0, 4 if weekend else 3))):
            pool = others if rng.random() < 0.03 else usual  # sometimes, a new shop
            merchant, low, high, first, last = pool[int(rng.integers(0, len(pool)))]
            city = home if rng.random() < 0.8 else str(rng.choice(HOME_AREA + OTHER_CITIES))
            hour = int(rng.integers(first, last + 1))
            add(_at(day, hour, rng), -rng.uniform(low, high), merchant, city)
        if rng.random() < 1 / 7:
            city = str(rng.choice(HOME_AREA))
            add(
                _at(day, int(rng.integers(9, 21)), rng), -10 * int(rng.integers(5, 31)), "ATM", city
            )
    return history


def _attack(
    rng: np.random.Generator, scenario: str, history: list[Transaction]
) -> list[Transaction]:
    """Fraudulent transactions appended right after the history (the last one is scored)."""
    last = max(tx.booked_at for tx in history)
    when = last + timedelta(hours=float(rng.uniform(2, 30)))

    def tx(
        index: int, at: datetime, amount: float, merchant: str, city: str, country: str
    ) -> Transaction:
        return Transaction(f"x{index}", at, -round(amount * 1000), merchant, city, country)

    if scenario == "foreign_card_fraud":
        return [tx(0, when, rng.uniform(800, 3000), "ELECTROWORLD LTD", "LAGOS", "NG")]
    if scenario == "card_testing":
        # Several tiny payments within minutes at an unknown online shop.
        return [
            tx(
                i,
                when + timedelta(minutes=3 * i),
                rng.uniform(1, 5),
                "GIFTCARDS ONLINE",
                "DUBLIN",
                "IE",
            )
            for i in range(4)
        ]
    if scenario == "night_account_drain":
        local = when.astimezone(ZONE).replace(hour=int(rng.integers(1, 5)))
        return [
            tx(0, local.astimezone(UTC), rng.uniform(1000, 4000), "ELECTRO DISCOUNT", "SFAX", "TN")
        ]
    if scenario == "inflated_known_merchant":
        debits = [t for t in history if t.amount_minor < 0 and t.city]
        known = debits[int(rng.integers(0, len(debits)))]
        amount = -known.amount_minor / 1000 * float(rng.uniform(8, 15))
        local = when.astimezone(ZONE).replace(hour=int(rng.integers(10, 19)))
        return [
            tx(0, local.astimezone(UTC), amount, known.counterparty, known.city or "TUNIS", "TN")
        ]
    raise ValueError(f"unknown scenario: {scenario}")


def normal_matrix(customers: int, seed: int) -> np.ndarray:
    """Features of normal debits (after a warm-up, when habits exist)."""
    rng = np.random.default_rng(seed)
    end = datetime(2026, 11, 1, tzinfo=UTC)
    rows: list[np.ndarray] = []
    for _ in range(customers):
        scored = spending_features(customer_history(rng, end), TIMEZONE)
        rows.extend(vector for _, vector in scored[WARM_UP_DEBITS:])
    return np.vstack(rows)


def attack_matrix(per_scenario: int, seed: int) -> tuple[np.ndarray, list[str]]:
    rng = np.random.default_rng(seed)
    end = datetime(2026, 11, 1, tzinfo=UTC)
    rows: list[np.ndarray] = []
    labels: list[str] = []
    for scenario in ATTACK_SCENARIOS:
        for _ in range(per_scenario):
            history = customer_history(rng, end)
            scored = spending_features(history + _attack(rng, scenario, history), TIMEZONE)
            rows.append(scored[-1][1])
            labels.append(scenario)
    return np.vstack(rows), labels
