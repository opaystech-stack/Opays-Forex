# OpaysBiz — Stack technique & commandes

## Stack validée (MVP 3 mois)
| Couche | Techno | Notes |
|--------|--------|-------|
| Mobile | **React Native via Expo (TypeScript)** | Android prioritaire, offline-first, source de vérité locale |
| Web | **Next.js (React + TS)** | Responsive complet (mobile↔desktop), pas un simple admin |
| Backend API | **NestJS (Node.js + TS)** | Modulaire, REST + OpenAPI |
| BDD cloud | **PostgreSQL 15+** | Multi-tenant, JSONB |
| BDD locale | **Expo SQLite + Drizzle ORM** | Chiffrée via SQLCipher |
| Cache / Queue | **Redis + BullMQ** | Sessions, sync, tâches async |
| IA / ML | **Python 3.11 + FastAPI** | Microservices indépendants |
| OCR | **PaddleOCR** (serveur) + **ML Kit** (on-device) | Factures/reçus |
| Vocal | **Whisper** (STT) + **expo-speech** (TTS natif au MVP) | VoxCPM différé en V2 |
| Assistant | **LLM open-source** (Llama/Mistral) + **RAG** (Qdrant/ChromaDB) | |
| WhatsApp | **Business API officielle** (360dialog/Twilio) | OpenWA = proto dev seulement |
| Stockage | **MinIO / S3** | Photos produits, factures, reçus |
| Infra | **Docker + Kubernetes**, AWS `af-south-1` (Le Cap) | Latence RDC |
| Observabilité | **Grafana + Prometheus** | |

## Abstractions obligatoires (pour rester flexible)
- `WhatsAppProvider` — démarre en OpenWA (proto) → bascule Business API sans toucher au métier.
- `BillingProvider` — forfait fixe au MVP → Lago en V2 pour le multi-paliers.
- `OcrProvider`, `SttProvider`, `TtsProvider` — modèles interchangeables.

## Environnement local détecté
Windows · PowerShell · Python 3.11.6 · Node.js v24.15.0.
À installer au moment voulu : Expo CLI / EAS CLI, Docker Desktop, gestionnaire de paquets (npm fourni).

## Gestionnaire de paquets JS
**npm** (workspaces) par défaut. Ne pas mélanger plusieurs gestionnaires.

## Commandes (à enrichir au fil du scaffolding)
> Les apps ne sont pas encore générées. Commandes de scaffolding documentées dans chaque
> `apps/*/README.md` et `services/ai/README.md`.

- Backend (NestJS) : `npm run start:dev` (dans `apps/backend`)
- Web (Next.js) : `npm run dev` (dans `apps/web`)
- Mobile (React Native/Expo) : `npx expo start` (dans `apps/mobile`)
- IA (FastAPI) : `uvicorn app.main:app --reload` (dans `services/ai`)

## Règles d'exécution (Windows)
- Shell = PowerShell : séparateur de commandes `;` (jamais `&&`).
- Les serveurs de dev (npm run dev, expo start, uvicorn --reload) NE doivent PAS être lancés
  en commande bloquante par l'agent : les lancer en process d'arrière-plan ou laisser l'humain.
- Tests : privilégier le mode « run once » (ex. `--run`) plutôt que `--watch`.
