"""Provider OCR réel basé sur PaddleOCR (production).

Import paresseux : PaddlePaddle/PaddleOCR ne sont chargés que si ce provider est instancié
(AI_OCR_PROVIDER=real). Non utilisé par les tests (qui emploient le mock).
"""
from __future__ import annotations

from .base import OcrResult


class PaddleOcrProvider:
    def __init__(self) -> None:
        from paddleocr import PaddleOCR  # noqa: PLC0415 (import paresseux volontaire)

        self._ocr = PaddleOCR(use_angle_cls=True, lang="fr")

    def extract_invoice(self, content: bytes, filename: str) -> OcrResult:
        # TODO(prod) : décoder l'image, exécuter self._ocr, puis structurer les lignes
        # via un modèle de mise en page (LayoutLM) ou des règles métier.
        raise NotImplementedError(
            "Extraction PaddleOCR à finaliser en production (décodage + structuration)"
        )
