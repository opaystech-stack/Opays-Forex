"""OpaysBiz — microservice IA (FastAPI) : OCR factures, saisie vocale (STT+NLU), assistant."""
from __future__ import annotations

from typing import List, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from .config import get_ocr_provider, get_stt_provider
from .nlu import parse_sale_command
from .scoring import score_credit

app = FastAPI(title="OpaysBiz AI Service", version="0.1.0")


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "opaysbiz-ai"}


@app.post("/ocr/invoice")
async def ocr_invoice(file: UploadFile = File(...)) -> dict:
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Fichier vide")
    provider = get_ocr_provider()
    return provider.extract_invoice(content, file.filename or "upload")


@app.post("/voice/transcribe")
async def voice_transcribe(
    file: Optional[UploadFile] = File(None),
    text: Optional[str] = Form(None),
) -> dict:
    if text is not None and text.strip():
        transcript = text.strip()
    elif file is not None:
        content = await file.read()
        if not content:
            raise HTTPException(status_code=400, detail="Audio vide")
        transcript = get_stt_provider().transcribe(content, file.filename or "audio")
    else:
        raise HTTPException(status_code=400, detail="Fournir 'file' (audio) ou 'text'")

    parsed = parse_sale_command(transcript)
    return {"text": transcript, "parsed": parsed}


class AssistantQuery(BaseModel):
    question: str


@app.post("/assistant/ask")
def assistant_ask(query: AssistantQuery) -> dict:
    # Au MVP, l'assistant métier (avec accès aux données du tenant) est porté côté NestJS.
    # Ce service fournit une réponse générique / point d'extension pour un LLM en production.
    q = query.question.strip()
    if not q:
        raise HTTPException(status_code=400, detail="Question vide")
    return {"answer": f"Question reçue : « {q} ». Réponse détaillée fournie par l'assistant métier."}


class CreditScoreRequest(BaseModel):
    monthly_sales_minor: List[int]
    returns_rate: float
    stockout_rate: float
    credit_repayment_rate: float
    months_active: int
    currency: str = "USD"


@app.post("/credit/score")
def credit_score(req: CreditScoreRequest) -> dict:
    # Scoring déterministe et explicable (parité avec le domaine NestJS).
    try:
        return score_credit(
            monthly_sales_minor=req.monthly_sales_minor,
            returns_rate=req.returns_rate,
            stockout_rate=req.stockout_rate,
            credit_repayment_rate=req.credit_repayment_rate,
            months_active=req.months_active,
            currency=req.currency,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
