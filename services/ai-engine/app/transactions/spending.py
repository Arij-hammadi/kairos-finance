"""Spending features: each debit compared with the same user's earlier transactions."""

import math
import statistics
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime
from zoneinfo import ZoneInfo

import numpy as np

# Order matters: it is the column order of the model's input matrix.
FEATURE_NAMES: tuple[str, ...] = (
    "amount",
    "amountVsMerchantUsual",
    "amountVsTypical",
    "amountVsLargest",
    "isNewMerchant",
    "isForeign",
    "isNewCity",
    "hourDeviation",
    "debitsLastHour",
)

# Hour habits need enough history to mean something.
MIN_DEBITS_FOR_HOURS = 5
MAX_RECENT_DEBITS = 10
RECENT_WINDOW_SECONDS = 3600
RATIO_LIMIT = 5.0


@dataclass(frozen=True)
class Transaction:
    id: str
    booked_at: datetime
    amount_minor: int
    counterparty: str
    city: str | None
    country: str | None


def _log_ratio(amount: float, reference: float) -> float:
    """log(amount / reference), bounded: 0 = as usual, +2.3 = ten times more."""
    value = math.log((amount + 1) / (reference + 1))
    return max(-RATIO_LIMIT, min(RATIO_LIMIT, value))


def _hour_distance(a: int, b: int) -> int:
    diff = abs(a - b) % 24
    return min(diff, 24 - diff)


def spending_features(
    transactions: list[Transaction], timezone: str
) -> list[tuple[Transaction, np.ndarray]]:
    """Features of every debit, computed only from the transactions booked before it.

    Amounts are in TND (log-scaled); ratios compare with the user's usual amount at this
    merchant (or overall for a new merchant) and with their largest debit so far.
    """
    zone = ZoneInfo(timezone)
    ordered = sorted(transactions, key=lambda tx: tx.booked_at)
    by_merchant: dict[str, list[float]] = defaultdict(list)
    all_amounts: list[float] = []
    cities: set[str] = set()
    countries: Counter[str] = Counter()
    hours: list[int] = []
    times: list[datetime] = []
    results: list[tuple[Transaction, np.ndarray]] = []

    for tx in ordered:
        if tx.amount_minor >= 0:
            continue  # credits (salary, refunds) are not spending
        amount = -tx.amount_minor / 1000
        local = tx.booked_at.astimezone(zone)
        merchant = tx.counterparty.strip().upper()
        known = by_merchant.get(merchant)
        home_country = countries.most_common(1)[0][0] if countries else None
        vector = np.array(
            [
                math.log1p(amount),
                # Compared with this merchant only when it is known (0 for a new merchant).
                _log_ratio(amount, statistics.median(known)) if known else 0.0,
                _log_ratio(amount, statistics.median(all_amounts)) if all_amounts else 0.0,
                _log_ratio(amount, max(all_amounts)) if all_amounts else 0.0,
                float(bool(all_amounts) and not known),
                float(tx.country is not None and home_country not in (None, tx.country)),
                float(tx.city is not None and bool(cities) and tx.city.upper() not in cities),
                float(min(_hour_distance(local.hour, hour) for hour in hours))
                if len(hours) >= MIN_DEBITS_FOR_HOURS
                else 0.0,
                # Bursts of payments within minutes are typical of stolen card testing.
                float(
                    min(
                        sum(
                            (tx.booked_at - past).total_seconds() <= RECENT_WINDOW_SECONDS
                            for past in times[-MAX_RECENT_DEBITS:]
                        ),
                        MAX_RECENT_DEBITS,
                    )
                ),
            ],
            dtype=np.float64,
        )
        results.append((tx, vector))

        by_merchant[merchant].append(amount)
        all_amounts.append(amount)
        if tx.city:
            cities.add(tx.city.upper())
        if tx.country:
            countries[tx.country] += 1
        hours.append(local.hour)
        times.append(tx.booked_at)
    return results
