"""Providers IA déterministes (tests / MVP) — sans modèle lourd."""
from __future__ import annotations

from .base import OcrResult


class MockOcrProvider:
    """Renvoie une facture structurée déterministe (indépendante du contenu binaire)."""

    def extract_invoice(self, content: bytes, filename: str) -> OcrResult:
        return {
            "supplier": "Fournisseur Démo",
            "date": "2025-06-01",
            "currency": "USD",
            "total_minor": 7500,
            "lines": [
                {
                    "label": "Robe wax",
                    "quantity": 3,
                    "unit_price_minor": 2500,
                    "line_total_minor": 7500,
                }
            ],
        }


class MockSttProvider:
    """Transcription déterministe pour les tests (le binaire audio est ignoré)."""

    DEFAULT_TEXT = "J'ai vendu trois robes rouges à vingt-cinq dollars"

    def transcribe(self, content: bytes, filename: str) -> str:
        return self.DEFAULT_TEXT
