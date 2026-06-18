"""NLU — parseur pur de commandes vocales commerciales en français.

Convertit les nombres écrits en lettres en entiers et extrait les entités d'une vente.
Logique sans dépendance externe → testable directement.
"""
from __future__ import annotations

import re
from typing import Optional, TypedDict

UNITS = {
    "zero": 0, "zéro": 0,
    "un": 1, "une": 1, "deux": 2, "trois": 3, "quatre": 4, "cinq": 5,
    "six": 6, "sept": 7, "huit": 8, "neuf": 9, "dix": 10, "onze": 11,
    "douze": 12, "treize": 13, "quatorze": 14, "quinze": 15, "seize": 16,
}
TENS = {
    "vingt": 20, "trente": 30, "quarante": 40, "cinquante": 50,
    "soixante": 60,
}
NUMBER_TOKENS = set(UNITS) | set(TENS) | {"cent", "cents", "mille", "et"}


def _normalize(text: str) -> str:
    return text.strip().lower()


def words_to_number(text: str) -> Optional[int]:
    """Convertit une suite de mots-nombres français en entier (0–999).

    Gère : 'trois' -> 3, 'vingt-cinq' -> 25, 'cent vingt' -> 120, 'deux cents' -> 200.
    Limite : ne gère pas les composés 80/90 ('quatre-vingt').
    """
    tokens = [t for t in re.split(r"[\s\-]+", _normalize(text)) if t]
    if not tokens:
        return None
    total = 0
    current = 0
    seen = False
    for tok in tokens:
        if tok == "et":
            continue
        if tok in UNITS:
            current += UNITS[tok]
            seen = True
        elif tok in TENS:
            current += TENS[tok]
            seen = True
        elif tok in ("cent", "cents"):
            current = (current or 1) * 100
            seen = True
        elif tok in ("mille", "milles"):
            total += (current or 1) * 1000
            current = 0
            seen = True
        else:
            break
    if not seen:
        return None
    return total + current


def _consume_leading_number(tokens: list[str]) -> tuple[Optional[int], list[str]]:
    """Consomme les mots-nombres en tête et renvoie (nombre, tokens restants)."""
    n = 0
    idx = 0
    seen = False
    while idx < len(tokens) and tokens[idx] in NUMBER_TOKENS:
        idx += 1
    if idx > 0:
        value = words_to_number(" ".join(tokens[:idx]))
        if value is not None:
            n = value
            seen = True
    return (n if seen else None), tokens[idx:]


def detect_currency(text: str) -> str:
    t = _normalize(text)
    if "franc" in t or "cdf" in t or "fc" in t:
        return "CDF"
    return "USD"


class ParsedSale(TypedDict, total=False):
    action: str
    quantity: int
    product: str
    unit_price_minor: int
    currency: str


_LEAD_VERBS = re.compile(r"^(j'ai\s+vendu|jai\s+vendu|vendu|vente\s*:?)\s+", re.IGNORECASE)


def parse_sale_command(text: str) -> Optional[ParsedSale]:
    """Extrait une vente d'une commande vocale française.

    Exemple : "J'ai vendu trois robes rouges à vingt-cinq dollars"
      -> {action: 'vente', quantity: 3, product: 'robes rouges',
          unit_price_minor: 2500, currency: 'USD'}
    """
    raw = _normalize(text)
    currency = detect_currency(raw)

    # Séparer quantité+produit (gauche) du prix (droite) sur " à ".
    parts = re.split(r"\bà\b", raw, maxsplit=1)
    left = parts[0]
    right = parts[1] if len(parts) > 1 else ""

    left = _LEAD_VERBS.sub("", left).strip()
    left_tokens = [t for t in re.split(r"\s+", left) if t]
    quantity, rest = _consume_leading_number(left_tokens)

    # Produit : on retire les mots de fin non pertinents.
    product = " ".join(rest).strip()
    product = re.sub(r"\b(chacune|chacun|l'unité|l'unite|unité|unite)\b", "", product).strip()
    product = re.sub(r"\s{2,}", " ", product).strip()

    # Prix : nombre avant la devise dans la partie droite.
    unit_price_minor: Optional[int] = None
    if right:
        price_part = re.split(r"\b(dollars?|francs?|cdf|fc|usd)\b", right)[0]
        price = words_to_number(price_part)
        if price is not None:
            unit_price_minor = price * 100

    if quantity is None and unit_price_minor is None and not product:
        return None

    result: ParsedSale = {"action": "vente", "currency": currency}
    if quantity is not None:
        result["quantity"] = quantity
    if product:
        result["product"] = product
    if unit_price_minor is not None:
        result["unit_price_minor"] = unit_price_minor
    return result
