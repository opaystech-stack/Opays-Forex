# OpaysBiz — Microservice IA (FastAPI)
# Contexte de build attendu : services/ai
#   docker build -t opaysbiz-ai services/ai
#
# Image LEGERE par defaut : providers OCR/STT en mock (cf. app/config.py).
# Pour le vrai OCR/STT (PaddleOCR/Whisper), remplacer requirements-docker.txt par requirements.txt
# (image volumineuse) et monter les modeles via un volume / stockage objet.

FROM python:3.11-slim AS runtime
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    AI_OCR_PROVIDER=mock \
    AI_STT_PROVIDER=mock

WORKDIR /app

COPY requirements-docker.txt ./
RUN pip install --no-cache-dir -r requirements-docker.txt

COPY app ./app

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
