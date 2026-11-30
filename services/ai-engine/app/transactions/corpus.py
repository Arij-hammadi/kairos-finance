"""Labelled statement labels for the categorizer.

Built from a curated list of public Tunisian and international merchants, the label formats
used by Tunisian banks (CB, PRLV, VIR, RETRAIT DAB) and random noise (cities, dates, card and
reference numbers). The mock bank's own category labels are never used: the bank keeps them
internal, like a real bank would.
"""

import numpy as np

CATEGORIES: tuple[str, ...] = (
    "groceries",
    "restaurants",
    "transport",
    "shopping",
    "health",
    "entertainment",
    "utilities",
    "telecom",
    "subscriptions",
    "housing",
    "cash",
    "income",
    "savings",
)

CITIES = (
    "TUNIS", "LA MARSA", "ARIANA", "LE BARDO", "BEN AROUS", "SOUSSE", "SFAX", "NABEUL",
    "BIZERTE", "MONASTIR", "HAMMAMET", "LAC 2", "MENZAH", "CARTHAGE", "MANOUBA",
)  # fmt: skip
EMPLOYERS = (
    "VERMEG", "TELNET", "SOFRECOM TUNISIE", "BIAT", "POULINA GROUP", "DELICE DANONE",
    "SAGEMCOM", "ONE TECH", "STB", "ATB", "TUNISIE TELECOM", "MINISTERE EDUCATION",
)  # fmt: skip
MONTHS = ("JAN", "FEV", "MAR", "AVR", "MAI", "JUIN", "JUIL", "AOUT", "SEPT", "OCT", "NOV", "DEC")

# Card payments: (category, merchant names as they appear on statements).
CARD_MERCHANTS: dict[str, tuple[str, ...]] = {
    "groceries": (
        "CARREFOUR", "CARREFOUR MARKET", "MONOPRIX", "MG", "MAGASIN GENERAL", "AZIZA", "GEANT",
        "SUPERMARCHE", "HYPERMARCHE", "EPICERIE", "BOUCHERIE", "BOULANGERIE", "FRUITS LEGUMES",
        "MARCHE CENTRAL", "SUPERETTE",
    ),
    "restaurants": (
        "CAFE", "CAFE PANORAMA", "RESTAURANT", "PIZZERIA", "PIZZERIA BELLA", "SNACK", "KFC",
        "BAGUETTE ET BAGUETTE", "SUSHI BAR", "GRILL", "SALON DE THE", "BRASSERIE", "FAST FOOD",
        "DAR EL JELD", "PATISSERIE", "CREPERIE",
    ),
    "transport": (
        "STATION AGIL", "SHELL", "TOTALENERGIES", "OLA ENERGY", "STAR OIL", "BOLT.EU TRIP",
        "YASSIR", "TAXI", "TUNISIE AUTOROUTES PEAGE", "SNCFT BILLET", "TRANSTU", "PARKING",
        "TUNISAIR", "LOUAGE", "STATION SERVICE",
    ),
    "shopping": (
        "ZARA", "ZARA TUNISIA MALL", "JUMIA TN ORDER", "H M", "DECATHLON", "MANGO",
        "LC WAIKIKI", "BATAM", "MYTEK", "TUNISIANET", "AZUR CITY", "TUNISIA MALL", "BOUTIQUE",
        "CHAUSSURES", "LIBRAIRIE",
    ),
    "health": (
        "PHARMACIE", "PARAPHARMACIE", "CLINIQUE", "LABORATOIRE ANALYSES", "CABINET MEDICAL",
        "DR", "DENTISTE", "OPTICIEN", "RADIOLOGIE", "HOPITAL",
    ),
    "entertainment": (
        "PATHE TUNIS CITY", "CINEMA", "THEATRE", "CONCERT", "BOWLING", "PLAYSTATION STORE",
        "STEAM PURCHASE", "PARC ATTRACTION", "FESTIVAL CARTHAGE", "BILLETTERIE", "MUSEE",
    ),
    "subscriptions": (
        "NETFLIX.COM", "SPOTIFY", "AMAZON PRIME", "APPLE.COM BILL", "GOOGLE PLAY",
        "YOUTUBE PREMIUM", "DISNEY PLUS", "CANAL PLUS", "DEEZER", "CHATGPT SUBSCRIPTION",
    ),
}  # fmt: skip

# Direct debits (PRLV): bills and memberships.
DIRECT_DEBITS: dict[str, tuple[str, ...]] = {
    "utilities": ("STEG", "STEG FACTURE", "SONEDE", "SONEDE EAU", "ONAS"),
    "telecom": (
        "OOREDOO", "OOREDOO FORFAIT", "ORANGE TUNISIE", "TUNISIE TELECOM", "TOPNET", "GLOBALNET",
    ),
    "subscriptions": ("CALIFORNIA GYM", "SALLE DE SPORT", "CLUB FITNESS", "ABONNEMENT"),
    "housing": ("SYNDIC", "ASSURANCE HABITATION", "CREDIT HABITAT"),
}  # fmt: skip

CARD_PREFIXES = ("CB", "PAIEMENT CB", "ACHAT CB", "TPE", "PAIEMENT", "CARTE")


def _card_label(rng: np.random.Generator, merchant: str) -> str:
    parts = [str(rng.choice(CARD_PREFIXES)), merchant]
    if rng.random() < 0.6:
        parts.append(str(rng.choice(CITIES)))
    if rng.random() < 0.4:
        parts.append(f"{rng.integers(1, 29):02d}/{rng.integers(1, 13):02d}")
    if rng.random() < 0.3:
        parts.append(f"X{rng.integers(1000, 9999)}")
    return " ".join(parts)


def _debit_label(rng: np.random.Generator, merchant: str) -> str:
    suffix = str(rng.choice(("", "FACTURE", "ECHEANCE", "MENSUEL", "REF")))
    reference = f"{rng.integers(100000, 999999)}" if rng.random() < 0.5 else ""
    return " ".join(part for part in ("PRLV", merchant, suffix, reference) if part)


def _transfer_label(rng: np.random.Generator, category: str) -> str:
    month = str(rng.choice(MONTHS))
    if category == "income":
        employer = str(rng.choice(EMPLOYERS))
        return str(
            rng.choice(
                (
                    f"VIR SALAIRE {employer}",
                    f"VIREMENT SALAIRE {month}",
                    f"VIR RECU {employer} PAIE {month}",
                    f"PRIME {employer}",
                    "REMBOURSEMENT CNAM",
                )
            )
        )
    if category == "savings":
        return str(
            rng.choice(
                (
                    "VIR PERMANENT EPARGNE",
                    "VIR RECU COMPTE COURANT",
                    "VERSEMENT EPARGNE",
                    "VIREMENT VERS LIVRET",
                    f"VIR EPARGNE {month}",
                )
            )
        )
    if category == "housing":
        return str(rng.choice((f"VIR LOYER {month}", f"LOYER {month}", "VIR PROPRIETAIRE LOYER")))
    if category == "cash":
        city = str(rng.choice(CITIES))
        return str(
            rng.choice(
                (f"RETRAIT DAB {city}", f"RETRAIT GAB {city}", "RETRAIT ESPECES", "ATM WITHDRAWAL")
            )
        )
    raise ValueError(f"no transfer format for {category}")


def build_corpus(per_merchant: int, seed: int) -> tuple[list[str], list[str], list[str]]:
    """Returns (labels, categories, groups); `groups` names the merchant behind each example.

    Grouping lets the evaluation hold out whole merchants, to measure how the model handles
    merchants it has never seen (the realistic case) and not only new spellings of known ones.
    """
    rng = np.random.default_rng(seed)
    labels: list[str] = []
    categories: list[str] = []
    groups: list[str] = []

    def add(text: str, category: str, group: str) -> None:
        labels.append(text)
        categories.append(category)
        groups.append(group)

    for category, merchants in CARD_MERCHANTS.items():
        for merchant in merchants:
            for _ in range(per_merchant):
                add(_card_label(rng, merchant), category, merchant)
    for category, merchants in DIRECT_DEBITS.items():
        for merchant in merchants:
            for _ in range(per_merchant):
                add(_debit_label(rng, merchant), category, merchant)
    for category in ("income", "savings", "housing", "cash"):
        for index in range(per_merchant * 5):
            # Transfers have no single merchant: spread them over 5 groups for the split.
            add(_transfer_label(rng, category), category, f"{category}-transfer-{index % 5}")
    return labels, categories, groups
