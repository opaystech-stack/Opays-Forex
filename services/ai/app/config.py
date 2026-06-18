"""Sélection des providers IA selon l'environnement."""
from __future__ import annotations

import os

from .providers.base import OcrProvider, SttProvider
from .providers.mock import MockOcrProvider, MockSttProvider


def get_ocr_provider() -> OcrProvider:
    if os.getenv("AI_OCR_PROVIDER", "mock") == "real":
        # Import paresseux : n'importe PaddleOCR qu'en production.
        from .providers.paddle_ocr import PaddleOcrProvider

        return PaddleOcrProvider()
    return MockOcrProvider()


def get_stt_provider() -> SttProvider:
    if os.getenv("AI_STT_PROVIDER", "mock") == "real":
        from .providers.whisper_stt import WhisperSttProvider

        return WhisperSttProvider()
    return MockSttProvider()
