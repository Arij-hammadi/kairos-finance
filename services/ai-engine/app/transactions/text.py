"""Normalization of bank statement labels before they reach the models."""

import re
import unicodedata

_DIGITS = re.compile(r"\d+")
_SPACES = re.compile(r"\s+")


def normalize_label(text: str) -> str:
    """Uppercase, no accents, no digits (dates, card and reference numbers carry no meaning)."""
    decomposed = unicodedata.normalize("NFKD", text)
    without_accents = "".join(char for char in decomposed if not unicodedata.combining(char))
    return _SPACES.sub(" ", _DIGITS.sub(" ", without_accents.upper())).strip()
