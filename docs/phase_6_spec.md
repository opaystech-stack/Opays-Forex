# Phase 6 — IA : saisie vocale, OCR & assistant

## Objectif
Réduire la saisie manuelle : **saisie vocale** (transcription Whisper + NLU qui extrait les
entités commerciales), **OCR de factures** (PaddleOCR → données structurées), et **assistant
conversationnel** (Agent Caissier / Conseiller) répondant aux questions du commerçant.

### Stratégie de test (sans téléchargements lourds)
Les modèles lourds (PaddlePaddle, Whisper/torch) **ne sont pas téléchargés** dans cet
environnement. On valide via :
- une **logique NLU pure** (parseur de commandes vocales françaises) — réellement testée ;
- des **providers mock** (OCR/STT) déterministes derrière des interfaces — les providers réels
  (PaddleOCR/Whisper) sont en *lazy import*, activables par variable d'environnement en prod ;
- côté NestJS, un **AiProvider mock in-process** en mode test (aucun appel réseau requis).

### Critères de succès (DoD)
- FastAPI : `pytest` vert (parseur NLU + endpoints avec providers mock).
- NestJS : `npm run build` + tests verts ; endpoints d'upload (image facture / audio) et
  assistant fonctionnent de bout en bout avec le provider IA mock ; cloisonnement tenant.

## 1. Microservice IA (Python / FastAPI) — `services/ai/`
Structure :
```
app/
  main.py            # FastAPI + routes
  config.py          # sélection providers via env
  nlu.py             # parseur pur de commandes vocales (FR) — testé
  providers/
    base.py          # protocoles OcrProvider / SttProvider
    mock.py          # providers déterministes (tests/MVP)
    paddle_ocr.py    # PaddleOCR (lazy import, prod)
    whisper_stt.py   # Whisper (lazy import, prod)
tests/
  test_nlu.py
  test_api.py
```
Endpoints :
- `GET /health`
- `POST /ocr/invoice` (multipart `file`) → `{ supplier?, date?, total_minor?, currency, lines:[...] }`
- `POST /voice/transcribe` (multipart `file` **ou** form `text=`) → `{ text, parsed }`
  où `parsed` = entités extraites (action, produit, quantité, prix, devise).
- `POST /assistant/ask` (`{ question }`) → `{ answer }`

Sélection providers : `AI_OCR_PROVIDER` / `AI_STT_PROVIDER` ∈ {`mock`, `real`} (défaut `mock`).

### NLU — parseur de commandes vocales (FR)
Convertit les nombres en lettres (« trois », « vingt-cinq ») en entiers et extrait :
- exemple : « J'ai vendu trois robes rouges à vingt-cinq dollars » →
  `{ action: "vente", quantity: 3, product: "robes rouges", unit_price_minor: 2500, currency: "USD" }`.
- Limites MVP : nombres 0–999 (hors 80/90 composés) ; suffisant pour les cas courants.

## 2. Intégration NestJS — module `ai`
- Interface `AiProvider` : `ocrInvoice(file)`, `transcribeAndParse(file)`, `assistantAsk(tenantId, question)`.
- `MockAiProvider` (in-process) : utilisé en test/local — résultats déterministes ; l'assistant
  calcule sur les données réelles du tenant (ex. chiffre d'affaires du jour).
- `HttpAiProvider` : relaie vers le microservice (`AI_SERVICE_URL`) via `fetch` (prod/intégration).
- Sélection : mock si `NODE_ENV=test` ou `AI_SERVICE_URL` absent, sinon HTTP.
- Endpoints (protégés, tenant-aware) :
  - `POST /ai/ocr/invoice` (multipart `file`) → données structurées de la facture.
  - `POST /ai/voice/sale` (multipart `file` ou `{ text }`) → **brouillon de vente** extrait
    (non créé automatiquement : confirmation en un clic côté client).
  - `POST /ai/assistant/ask` (`{ question }`) → réponse de l'assistant.

## 3. Sécurité
JWT requis ; `tenantId` issu du token ; l'assistant ne lit que les données du tenant courant.
Les fichiers uploadés sont traités en mémoire (taille limitée) et non persistés au MVP.

## 4. Hors périmètre (différé)
Fine-tuning Whisper sur accents congolais, LayoutLM, RAG/base vectorielle, inférence on-device,
téléchargement et service des modèles réels en production.
