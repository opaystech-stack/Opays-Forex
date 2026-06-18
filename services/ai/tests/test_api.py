from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_ocr_invoice_mock():
    res = client.post(
        "/ocr/invoice",
        files={"file": ("facture.png", b"\x89PNG\r\n fake image bytes", "image/png")},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["currency"] == "USD"
    assert body["total_minor"] == 7500
    assert len(body["lines"]) == 1


def test_ocr_invoice_empty_file():
    res = client.post(
        "/ocr/invoice",
        files={"file": ("vide.png", b"", "image/png")},
    )
    assert res.status_code == 400


def test_voice_transcribe_with_text():
    res = client.post(
        "/voice/transcribe",
        data={"text": "J'ai vendu trois robes rouges à vingt-cinq dollars"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["parsed"]["quantity"] == 3
    assert body["parsed"]["unit_price_minor"] == 2500


def test_voice_transcribe_with_audio_mock():
    res = client.post(
        "/voice/transcribe",
        files={"file": ("audio.wav", b"RIFF fake audio", "audio/wav")},
    )
    assert res.status_code == 200
    body = res.json()
    # Le mock STT renvoie une commande déterministe correctement parsée.
    assert body["parsed"]["quantity"] == 3


def test_voice_transcribe_missing_input():
    res = client.post("/voice/transcribe")
    assert res.status_code == 400


def test_assistant_ask():
    res = client.post("/assistant/ask", json={"question": "Combien ai-je vendu ?"})
    assert res.status_code == 200
    assert "answer" in res.json()
