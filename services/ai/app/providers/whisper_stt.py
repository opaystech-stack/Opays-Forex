"""Provider STT réel basé sur Whisper (production).

Import paresseux : Whisper/torch ne sont chargés que si ce provider est instancié
(AI_STT_PROVIDER=real). Non utilisé par les tests (qui emploient le mock).
"""
from __future__ import annotations

import os
import tempfile


class WhisperSttProvider:
    def __init__(self) -> None:
        import whisper  # noqa: PLC0415 (import paresseux volontaire)

        self._model = whisper.load_model(os.getenv("WHISPER_MODEL", "base"))

    def transcribe(self, content: bytes, filename: str) -> str:
        suffix = os.path.splitext(filename)[1] or ".wav"
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
            tmp.write(content)
            path = tmp.name
        try:
            result = self._model.transcribe(path, language="fr")
            return str(result.get("text", "")).strip()
        finally:
            try:
                os.remove(path)
            except OSError:
                pass
