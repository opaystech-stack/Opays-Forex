"""Tests du moteur de scoring de micro-crédit.

Couvre les vecteurs de parité figés (V1/V2/V3) partagés avec NestJS, des cas de bornes,
et les entrées invalides (ValueError côté fonction, HTTP 400 côté endpoint).
"""
import math

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.scoring import score_credit

client = TestClient(app)


# --- Vecteurs de parité (Annexe A — sorties EXACTES figées) -------------------

def test_parity_v1_commercant_sain():
    result = score_credit(
        monthly_sales_minor=[100000, 110000, 105000, 120000, 115000, 130000],
        returns_rate=0.03,
        stockout_rate=0.05,
        credit_repayment_rate=0.95,
        months_active=12,
        currency="USD",
    )
    assert result["score"] == 868
    assert result["grade"] == "A"
    assert result["risk_band"] == "low"
    assert result["max_loan_minor"] == 170000
    assert result["recommended_term_days"] == 90


def test_parity_v2_jeune_instable():
    result = score_credit(
        monthly_sales_minor=[0, 50000, 0, 80000],
        returns_rate=0.20,
        stockout_rate=0.30,
        credit_repayment_rate=0.50,
        months_active=4,
        currency="USD",
    )
    assert result["score"] == 323
    assert result["grade"] == "E"
    assert result["risk_band"] == "high"
    assert result["max_loan_minor"] == 0
    assert result["recommended_term_days"] == 0


def test_parity_v3_limites():
    result = score_credit(
        monthly_sales_minor=[100000, 100000, 100000, 100000, 100000, 100000],
        returns_rate=0.0,
        stockout_rate=0.0,
        credit_repayment_rate=1.0,
        months_active=24,
        currency="USD",
    )
    assert result["score"] == 900
    assert result["grade"] == "A"
    assert result["risk_band"] == "low"
    assert result["max_loan_minor"] == 150000
    assert result["recommended_term_days"] == 90


# --- Structure de la réponse --------------------------------------------------

def test_factors_structure():
    result = score_credit(
        monthly_sales_minor=[100000, 100000, 100000, 100000, 100000, 100000],
        returns_rate=0.0,
        stockout_rate=0.0,
        credit_repayment_rate=1.0,
        months_active=24,
        currency="USD",
    )
    factors = result["factors"]
    assert [f["name"] for f in factors] == [
        "ventes_regulieres",
        "tendance_ventes",
        "taux_retours",
        "rupture_stock",
        "remboursement_credit",
    ]
    # Les poids somment à 1.0 et chaque valeur est bornée dans [0, 1].
    assert math.isclose(sum(f["impact"] for f in factors), 1.0)
    for f in factors:
        assert 0.0 <= f["value"] <= 1.0


# --- Bornes -------------------------------------------------------------------

def test_score_bounds_perfect_single_month():
    # Une seule entrée : cv=0 (régularité maximale), tendance neutre (a==b => ratio 0).
    result = score_credit(
        monthly_sales_minor=[100000],
        returns_rate=0.0,
        stockout_rate=0.0,
        credit_repayment_rate=1.0,
        months_active=6,
        currency="USD",
    )
    assert 0 <= result["score"] <= 1000
    # weighted = 0.30*1 + 0.20*0.5 + 0.15 + 0.15 + 0.20 = 0.90 => score 900.
    assert result["score"] == 900


def test_score_zero_when_no_maturity():
    # months_active=0 => maturity=0 => raw=0 => score=0 => grade E.
    result = score_credit(
        monthly_sales_minor=[100000, 100000, 100000],
        returns_rate=0.0,
        stockout_rate=0.0,
        credit_repayment_rate=1.0,
        months_active=0,
        currency="USD",
    )
    assert result["score"] == 0
    assert result["grade"] == "E"
    assert result["risk_band"] == "high"
    assert result["max_loan_minor"] == 0
    assert result["recommended_term_days"] == 0


def test_grade_boundaries_rate_extremes():
    # Taux aux bornes acceptées [0, 1] ne lèvent pas d'erreur.
    result = score_credit(
        monthly_sales_minor=[100000, 100000],
        returns_rate=1.0,
        stockout_rate=1.0,
        credit_repayment_rate=0.0,
        months_active=12,
        currency="USD",
    )
    assert 0 <= result["score"] <= 1000


# --- Entrées invalides (ValueError côté fonction) -----------------------------

def test_invalid_empty_sales_raises():
    with pytest.raises(ValueError):
        score_credit(
            monthly_sales_minor=[],
            returns_rate=0.1,
            stockout_rate=0.1,
            credit_repayment_rate=0.9,
            months_active=12,
            currency="USD",
        )


def test_invalid_rate_above_one_raises():
    with pytest.raises(ValueError):
        score_credit(
            monthly_sales_minor=[100000],
            returns_rate=1.5,
            stockout_rate=0.1,
            credit_repayment_rate=0.9,
            months_active=12,
            currency="USD",
        )


def test_invalid_rate_below_zero_raises():
    with pytest.raises(ValueError):
        score_credit(
            monthly_sales_minor=[100000],
            returns_rate=0.1,
            stockout_rate=-0.1,
            credit_repayment_rate=0.9,
            months_active=12,
            currency="USD",
        )


# --- Endpoint POST /credit/score ----------------------------------------------

def test_endpoint_parity_v1():
    res = client.post(
        "/credit/score",
        json={
            "monthly_sales_minor": [100000, 110000, 105000, 120000, 115000, 130000],
            "returns_rate": 0.03,
            "stockout_rate": 0.05,
            "credit_repayment_rate": 0.95,
            "months_active": 12,
            "currency": "USD",
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["score"] == 868
    assert body["grade"] == "A"
    assert body["risk_band"] == "low"
    assert body["max_loan_minor"] == 170000
    assert body["recommended_term_days"] == 90
    assert len(body["factors"]) == 5


def test_endpoint_invalid_empty_sales_returns_400():
    res = client.post(
        "/credit/score",
        json={
            "monthly_sales_minor": [],
            "returns_rate": 0.1,
            "stockout_rate": 0.1,
            "credit_repayment_rate": 0.9,
            "months_active": 12,
            "currency": "USD",
        },
    )
    assert res.status_code == 400


def test_endpoint_invalid_rate_returns_400():
    res = client.post(
        "/credit/score",
        json={
            "monthly_sales_minor": [100000],
            "returns_rate": 1.5,
            "stockout_rate": 0.1,
            "credit_repayment_rate": 0.9,
            "months_active": 12,
            "currency": "USD",
        },
    )
    assert res.status_code == 400
