# OpaysBiz

> Parlez. Vendez. Gérez. OpaysBiz s'occupe du reste.

Plateforme SaaS de **gestion commerciale intelligente** pour les PME et commerçants d'Afrique
(RDC d'abord). Mobile-first, offline-first, IA-first, WhatsApp-natif.

## Piliers
- **Offline-first** — fonctionne 100 % sans Internet, sync transparente.
- **IA-first** — saisie vocale, OCR de factures, assistant conversationnel, agents.
- **WhatsApp-natif** — notifications, commandes, factures, relances, catalogue.

## Statut
✅ **12 phases livrées, compilées et testées** (backend, web, IA, mobile). Voir le rapport
complet : [`docs/final_project_summary.md`](docs/final_project_summary.md) et l'historique
d'ingénierie : [`docs/roadmap.md`](docs/roadmap.md).

## Structure du monorepo
```
apps/
  mobile/      React Native via Expo (Router) — Android, offline-first, Drizzle ORM + Expo SQLite/SQLCipher
  web/         Next.js (responsive desktop + mobile)
  backend/     NestJS (API REST, sync, providers, abonnements, admin)
services/
  ai/          Python FastAPI (OCR PaddleOCR, vocal Whisper, assistant LLM+RAG, scoring credit)
packages/
  design-system/   Tokens UI partages mobile <-> web
  shared-types/    Contrats / types partages
docs/          Documentation technique (specs par phase, synthese finale, handover)
.kiro/         Configuration agent (steering, hooks, specs)
```

## Prérequis
- **Node.js 20+** (détecté : v24.15.0) · **npm** (gestionnaire par défaut, workspaces)
- **Python 3.11+** (détecté : 3.11.6)
- **Expo CLI / EAS CLI** (mobile React Native ; SDK Expo épinglé, build natif via EAS Build)
- **Docker Desktop** (optionnel en dev ; recommandé pour la production)

> Windows / PowerShell : séparateur de commandes `;` (jamais `&&`). Ne pas lancer les serveurs
> de dev en commande bloquante (process d'arrière-plan ou exécution manuelle).

---

## Démarrage rapide (local)

Depuis la racine du monorepo, installer les dépendances JS (workspaces npm) :
```powershell
npm install
```

### 1. Backend — NestJS (`apps/backend`)
```powershell
cd apps/backend
npm run start:dev      # API sur http://localhost:3000 (Swagger : /docs)
```
Tests :
```powershell
npm test               # tests unitaires (domaine)
npm run test:e2e       # tests end-to-end (--runInBand)
```
> En dev/test, la base est une **SQLite sql.js** (aucune installation requise). Pour la
> production, configurer PostgreSQL (voir « Vers la production »).

### 2. Web — Next.js (`apps/web`)
```powershell
cd apps/web
npm run dev            # http://localhost:3000 par defaut du framework (adapter le port si besoin)
```
Build de production :
```powershell
npx next build
```
> Configurer `NEXT_PUBLIC_API_URL` pour pointer vers l'API backend.

### 3. Service IA — FastAPI (`services/ai`)
```powershell
cd services/ai
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
Tests :
```powershell
.\.venv\Scripts\python -m pytest
```
> Les modèles lourds (PaddleOCR/Whisper/LLM) sont en import paresseux et non committés ;
> providers mock par défaut pour les tests.

### 4. Mobile — React Native via Expo (`apps/mobile`)
```powershell
cd apps/mobile
npm install
npm run typecheck      # TypeScript strict
npm test               # Jest + React Native Testing Library + fast-check (run once)
npx expo start         # serveur de dev (Expo Router) ; build natif via EAS Build
```
> L'app cible `API_BASE_URL` (défaut émulateur Android : `http://10.0.2.2:3000`), surchargeable
> via la configuration Expo (`app.config` / variables d'environnement `EXPO_PUBLIC_*`).

---

## Vers la production (recommandations)

Étapes recommandées pour passer du local à la production :

1. **Secrets & configuration**
   - Fournir tous les secrets via variables d'environnement (jamais commités) : `JWT_ACCESS_SECRET`,
     `JWT_REFRESH_SECRET`, identifiants base de données, clés providers (WhatsApp Business API,
     Mobile Money), accès stockage objet. Partir de `.env.example`.

2. **Base de données — PostgreSQL managé**
   - Provisionner **PostgreSQL 15+** (ex. AWS RDS en `af-south-1` / Le Cap pour la latence RDC).
   - Basculer TypeORM de `sqljs` vers le driver `postgres` (le code métier reste inchangé).
   - **Désactiver `synchronize`** et adopter des **migrations** versionnées. Activer la
     **Row-Level Security** pour renforcer l'isolation multi-tenant côté base.
   - Chiffrement au repos (AES-256), sauvegardes automatiques, réplicas de lecture si besoin.

3. **Conteneurisation & orchestration — Docker / Kubernetes**
   - Images Docker par service (backend NestJS, web Next.js, services IA FastAPI).
   - Déploiement **Kubernetes** (AWS `af-south-1`), avec autoscaling, sondes liveness/readiness,
     secrets gérés (Secrets Manager / Vault), TLS 1.3 terminé à l'ingress.
   - **Redis + BullMQ** managés pour sessions, files de sync et tâches asynchrones.
   - **MinIO / S3** pour le stockage objet (photos produits, factures, reçus, modèles IA).

4. **CI/CD**
   - Pipeline (GitHub Actions / GitLab CI) : lint + **tests** (unit, e2e, pytest, jest/fast-check) +
     **scan de sécurité** des dépendances + build des images + déploiement.
   - **Revue humaine obligatoire** avant merge ; jamais de merge automatique. Tout code (y compris
     généré par IA) passe la même CI/CD.
   - Versionner les dépendances (versions patchées), build APK/AAB signé via **EAS Build** pour le mobile.

5. **Services IA en production**
   - Héberger PaddleOCR / Whisper / LLM (Llama/Mistral) + base vectorielle RAG (Qdrant/ChromaDB)
     sur des serveurs dédiés (GPU si nécessaire) ; monter les **modèles volumineux** via volume
     ou stockage objet (non committés).
   - Modèles légers (Whisper tiny/base, LLM quantisé 4-bit) embarqués pour l'offline mobile.

6. **WhatsApp & paiements**
   - Basculer `WhatsAppProvider` d'OpenWA (proto) vers la **Business API officielle**
     (360dialog/Twilio). Vérification de signature, anti-rejeu, rate limiting, idempotence.
   - Intégrer Mobile Money (M-Pesa, Airtel Money, Orange Money) derrière des abstractions.

7. **Observabilité & exploitation**
   - **Grafana + Prometheus** (métriques), logs centralisés, traçabilité.
   - **Audit log immuable** des actions sensibles (qui, quoi, quand).
   - Alerting sur erreurs de sync, échecs de webhooks, latence.

8. **Conformité**
   - RGPD / OHADA sur les données personnelles et de conversation ; privacy-by-design ;
     anonymisation des données d'entraînement IA.

---

## Documentation
- Rapport de synthèse : [`docs/final_project_summary.md`](docs/final_project_summary.md)
- Feuille de route & phases : [`docs/roadmap.md`](docs/roadmap.md)
- Spécifications par phase : `docs/phase_<n>_spec.md`
- Conventions & vision : `.kiro/steering/*.md`
