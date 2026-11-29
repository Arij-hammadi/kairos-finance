"""Synthetic login data: normal behaviour for training, labelled attacks for evaluation.

Real labelled attack data is not available (ADR 0006). The generator encodes documented
behaviour: most logins come from known devices and places at usual hours; travel is slow;
attacks combine new devices, distant or anonymized networks, failures and odd hours.
Deterministic for a given seed, so training is reproducible.
"""

import numpy as np

from app.login.features import LoginFeatures, to_vector

ATTACK_SCENARIOS: tuple[str, ...] = (
    "credential_stuffing",
    "impossible_travel",
    "anonymizing_network",
    "odd_hour_takeover",
)


def _normal_login(rng: np.random.Generator) -> LoginFeatures:
    new_device = rng.random() < 0.06
    traveling = rng.random() < 0.01
    has_geo = rng.random() > 0.03
    if traveling:
        distance = float(rng.uniform(300, 2500))
        # Real travel takes time: at most airliner speed, plus time spent on the ground.
        hours = distance / 700 + float(rng.exponential(10))
    else:
        distance = float(rng.exponential(8))
        hours = float(rng.exponential(20)) + 0.1
    speed = distance / max(hours, 1 / 60)
    failures = int(rng.choice([0, 1, 2], p=[0.9, 0.08, 0.02]))
    return LoginFeatures(
        is_new_device=new_device,
        device_seen_count=0 if new_device else int(rng.integers(1, 120)),
        is_new_country=traveling,
        distance_from_last_km=distance if has_geo else None,
        travel_speed_kmh=speed if has_geo else None,
        hour_deviation=float(rng.choice([0, 1, 2, 3, 4], p=[0.6, 0.25, 0.1, 0.04, 0.01])),
        failed_attempts_1h=failures,
        ip_blocklisted=rng.random() < 0.002,
        timezone_mismatch=rng.random() < 0.02,
    )


def _attack_login(rng: np.random.Generator, scenario: str) -> LoginFeatures:
    if scenario == "credential_stuffing":
        distance = float(rng.uniform(500, 5000))
        hours = float(rng.exponential(5)) + 0.05
        return LoginFeatures(
            is_new_device=True,
            device_seen_count=0,
            is_new_country=rng.random() < 0.7,
            distance_from_last_km=distance,
            travel_speed_kmh=distance / hours,
            hour_deviation=float(rng.integers(0, 13)),
            failed_attempts_1h=int(rng.integers(3, 11)),
            ip_blocklisted=rng.random() < 0.4,
            timezone_mismatch=rng.random() < 0.5,
        )
    if scenario == "impossible_travel":
        distance = float(rng.uniform(1500, 9000))
        hours = float(rng.uniform(0.05, 1.0))
        return LoginFeatures(
            is_new_device=rng.random() < 0.8,
            device_seen_count=0,
            is_new_country=True,
            distance_from_last_km=distance,
            travel_speed_kmh=distance / hours,
            hour_deviation=float(rng.integers(0, 7)),
            failed_attempts_1h=int(rng.integers(0, 3)),
            ip_blocklisted=False,
            timezone_mismatch=rng.random() < 0.6,
        )
    if scenario == "anonymizing_network":
        distance = float(rng.uniform(500, 3000))
        hours = float(rng.exponential(3)) + 0.1
        new_device = rng.random() < 0.7
        return LoginFeatures(
            is_new_device=new_device,
            device_seen_count=0 if new_device else int(rng.integers(1, 30)),
            is_new_country=rng.random() < 0.9,
            distance_from_last_km=distance,
            travel_speed_kmh=distance / hours,
            hour_deviation=float(rng.integers(0, 9)),
            failed_attempts_1h=int(rng.integers(0, 4)),
            ip_blocklisted=True,
            timezone_mismatch=rng.random() < 0.7,
        )
    if scenario == "odd_hour_takeover":
        # Subtle: same country, plausible distance, but a new device at an unusual hour.
        distance = float(rng.uniform(5, 300))
        hours = float(rng.exponential(10)) + 0.5
        return LoginFeatures(
            is_new_device=True,
            device_seen_count=0,
            is_new_country=False,
            distance_from_last_km=distance,
            travel_speed_kmh=distance / hours,
            hour_deviation=float(rng.integers(5, 13)),
            failed_attempts_1h=int(rng.integers(0, 4)),
            ip_blocklisted=False,
            timezone_mismatch=rng.random() < 0.3,
        )
    raise ValueError(f"unknown scenario: {scenario}")


def generate_normal(count: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    return np.vstack([to_vector(_normal_login(rng)) for _ in range(count)])


def generate_attacks(count_per_scenario: int, seed: int) -> tuple[np.ndarray, list[str]]:
    rng = np.random.default_rng(seed)
    rows: list[np.ndarray] = []
    labels: list[str] = []
    for scenario in ATTACK_SCENARIOS:
        for _ in range(count_per_scenario):
            rows.append(to_vector(_attack_login(rng, scenario)))
            labels.append(scenario)
    return np.vstack(rows), labels
