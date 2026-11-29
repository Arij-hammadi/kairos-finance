"""Login security features: the request contract and the model's numeric vector."""

import math

import numpy as np
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

# Order matters: it is the column order of the model's input matrix.
FEATURE_NAMES: tuple[str, ...] = (
    "isNewDevice",
    "deviceSeenCount",
    "isNewCountry",
    "distanceFromLastKm",
    "travelSpeedKmh",
    "hourDeviation",
    "failedAttempts1h",
    "ipBlocklisted",
    "timezoneMismatch",
)

MAX_FAILED_ATTEMPTS = 10


class LoginFeatures(BaseModel):
    """Same fields as SecurityFeatures in @kairos/shared (camelCase over the wire)."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="ignore")

    is_new_device: bool
    device_seen_count: int = Field(ge=0, le=1_000_000)
    is_new_country: bool
    distance_from_last_km: float | None = Field(default=None, ge=0, le=25_000)
    travel_speed_kmh: float | None = Field(default=None, ge=0, le=2_000_000)
    hour_deviation: float | None = Field(default=None, ge=0, le=12)
    # Explicit alias: the generator would produce "failedAttempts1H".
    failed_attempts_1h: int = Field(alias="failedAttempts1h", ge=0, le=10_000)
    ip_blocklisted: bool
    timezone_mismatch: bool


def to_vector(features: LoginFeatures) -> np.ndarray:
    """Numeric vector in FEATURE_NAMES order. Unknown values count as 0 (nothing unusual).

    Counts, distances and speeds are log-scaled: 10 km vs 20 km matters as much as
    1000 km vs 2000 km, and a few extreme values must not dominate the model.
    """
    return np.array(
        [
            float(features.is_new_device),
            math.log1p(features.device_seen_count),
            float(features.is_new_country),
            math.log1p(features.distance_from_last_km or 0.0),
            math.log1p(features.travel_speed_kmh or 0.0),
            features.hour_deviation or 0.0,
            float(min(features.failed_attempts_1h, MAX_FAILED_ATTEMPTS)),
            float(features.ip_blocklisted),
            float(features.timezone_mismatch),
        ],
        dtype=np.float64,
    )
