"""Moteur de scoring de micro-crédit — déterministe et explicable (PAS de boîte noire).

Réplique verbatim le « Contrat de parité du scoring » (Annexe A, Phase 11). Les formules
DOIVENT rester identiques à la version TypeScript (`domain/credit-score.ts`) pour garantir
un score entier strictement identique côté service IA (Python) et côté mock NestJS.

Logique pure, sans dépendance externe → directement testable.
"""
from __future__ import annotations

import math
from typing import Sequence, TypedDict


def clamp01(x: float) -> float:
    return max(0.0, min(1.0, x))


def _clamp(x: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, x))


def mean(xs: Sequence[float]) -> float:
    """Moyenne arithmétique ; 0 si la liste est vide."""
    if not xs:
        return 0.0
    return sum(xs) / len(xs)


def population_std_dev(xs: Sequence[float]) -> float:
    """Écart-type de population : sqrt(mean((x - mean(xs))^2))."""
    if not xs:
        return 0.0
    m = mean(xs)
    return math.sqrt(mean([(x - m) ** 2 for x in xs]))


class Factor(TypedDict):
    name: str
    impact: float
    value: float


class CreditScoreResult(TypedDict):
    score: int
    grade: str
    risk_band: str
    max_loan_minor: int
    recommended_term_days: int
    factors: list[Factor]


# Poids des facteurs (somme = 1.0).
_W_REGULARITE = 0.30
_W_TENDANCE = 0.20
_W_RETOURS = 0.15
_W_RUPTURE = 0.15
_W_REMBOURSEMENT = 0.20

_GRADE_MULT = {"A": 1.5, "B": 1.0, "C": 0.5, "D": 0.0, "E": 0.0}
_GRADE_TERM = {"A": 90, "B": 60, "C": 30, "D": 0, "E": 0}


def score_credit(
    monthly_sales_minor: Sequence[int],
    returns_rate: float,
    stockout_rate: float,
    credit_repayment_rate: float,
    months_active: int,
    currency: str = "USD",
) -> CreditScoreResult:
    """Calcule le score de crédit (0..1000) d'un tenant à partir de ses features.

    Applique les formules de l'Annexe A verbatim, avec arrondi demi-supérieur
    `floor(1000 * raw + 0.5)` pour garantir un entier identique entre implémentations.

    Lève ``ValueError`` si ``monthly_sales_minor`` est vide ou si un taux est hors [0, 1].
    """
    if not monthly_sales_minor:
        raise ValueError("monthly_sales_minor ne doit pas être vide")
    for name, rate in (
        ("returns_rate", returns_rate),
        ("stockout_rate", stockout_rate),
        ("credit_repayment_rate", credit_repayment_rate),
    ):
        if rate < 0 or rate > 1:
            raise ValueError(f"{name} doit être dans [0, 1] (reçu : {rate})")

    sales = list(monthly_sales_minor)

    # 1) Régularité des ventes (poids 0.30) : 1 - coefficient de variation borné.
    m = mean(sales)
    cv = (population_std_dev(sales) / m) if m > 0 else 1.0
    f_regularite = clamp01(1 - cv)

    # 2) Tendance (poids 0.20) : moyenne 2nde moitié vs 1re moitié.
    n = len(sales)
    half = n // 2
    first_half = sales[0:half]
    second_half = sales[half:n]
    a = mean(first_half)
    b = mean(second_half)
    ratio = ((b - a) / a) if a > 0 else 0.0
    f_tendance = clamp01(0.5 + 0.5 * _clamp(ratio, -1.0, 1.0))

    # 3..5) Qualité opérationnelle / crédit.
    f_retours = clamp01(1 - returns_rate)
    f_rupture = clamp01(1 - stockout_rate)
    f_remboursement = clamp01(credit_repayment_rate)

    # Somme pondérée et maturité.
    weighted = (
        _W_REGULARITE * f_regularite
        + _W_TENDANCE * f_tendance
        + _W_RETOURS * f_retours
        + _W_RUPTURE * f_rupture
        + _W_REMBOURSEMENT * f_remboursement
    )
    maturity = clamp01(months_active / 6)
    raw = weighted * maturity
    score = math.floor(1000 * raw + 0.5)

    # Grade / bande de risque.
    if score >= 800:
        grade = "A"
    elif score >= 650:
        grade = "B"
    elif score >= 500:
        grade = "C"
    elif score >= 350:
        grade = "D"
    else:
        grade = "E"
    risk_band = "low" if grade in ("A", "B") else "medium" if grade == "C" else "high"

    # Plafond & durée.
    max_loan_minor = math.floor(mean(sales) * _GRADE_MULT[grade])
    recommended_term_days = _GRADE_TERM[grade]

    factors: list[Factor] = [
        {"name": "ventes_regulieres", "impact": _W_REGULARITE, "value": f_regularite},
        {"name": "tendance_ventes", "impact": _W_TENDANCE, "value": f_tendance},
        {"name": "taux_retours", "impact": _W_RETOURS, "value": f_retours},
        {"name": "rupture_stock", "impact": _W_RUPTURE, "value": f_rupture},
        {"name": "remboursement_credit", "impact": _W_REMBOURSEMENT, "value": f_remboursement},
    ]

    return {
        "score": score,
        "grade": grade,
        "risk_band": risk_band,
        "max_loan_minor": max_loan_minor,
        "recommended_term_days": recommended_term_days,
        "factors": factors,
    }
