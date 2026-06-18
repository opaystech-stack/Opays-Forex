"""Protocoles des providers IA (OCR, STT)."""
from __future__ import annotations

from typing import Protocol, TypedDict


class OcrLine(TypedDict, total=False):
    label: str
    quantity: int
    unit_price_minor: int
    line_total_minor: int


class OcrResult(TypedDict, total=False):
    supplier: str
    date: str
    currency: str
    total_minor: int
    lines: list[OcrLine]


class OcrProvider(Protocol):
    def extract_invoice(self, content: bytes, filename: str) -> OcrResult:
        ...


class SttProvider(Protocol):
    def transcribe(self, content: bytes, filename: str) -> str:
        ...
