# OpaysBiz

> Parlez. Vendez. Gérez. OpaysBiz s'occupe du reste.

Plateforme SaaS de **gestion commerciale intelligente** pour les PME et commerçants d'Afrique
(RDC d'abord). Mobile-first, offline-first, IA-first, WhatsApp-natif.

## Piliers
- **Offline-first** — fonctionne 100 % sans Internet, sync transparente.
- **IA-first** — saisie vocale, OCR de factures, assistant conversationnel, agents.
- **WhatsApp-natif** — notifications, commandes, factures, relances, catalogue.

## Statut
✅ **Priorité 1 — Backend + Web fonctionnels** : build, tests unitaires et e2e passent.
✅ **Priorité 2 — Environnement Expo** : `bun install` + `bunx expo start --lan` démarrent.
⏳ **Priorité 3 — Test iPhone** : serveur Expo prêt, en attente de scan physique via Expo Go.
⏳ **Priorité 4 — Qualité** : README mis à jour, ESLint/Husky/CI à finaliser.

## Structure du monorepo
```
apps/
  mobile/      React Native via Expo (Router) — iOS/Android, offline-first, Drizzle ORM + Expo SQLite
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
- **Node.js 20+** (détecté : v24.15.0) · **npm** (backend) · **Bun 1.3+** (mobile recommandé)
- **Python 3.11+** (détecté : 3.11.6)
- **Expo CLI / EAS CLI** (mobile React Native)
- **Docker Desktop** (optionnel en dev ; recommandé pour la production)

> Windows / git-bash (MSYS) : préférer `&&` et les chemins POSIX. PowerShell : séparateur `;`.

---

## Démarrage rapide (local)

### Backend — NestJS (`apps/backend`)
```bash
cd apps/backend
npm install
npm run start:dev      # API sur http://localhost:3000 (Swagger : /docs)
```
Tests :
```bash
npm test               # tests unitaires (265 passed)
npm run test:e2e       # tests end-to-end (73 passed)
```
> En dev/test, la base est une **SQLite sql.js** (aucune installation requise). En production,
> configurer PostgreSQL avec `DB_SYNCHRONIZE=false` et migrations TypeORM.

### Web — Next.js (`apps/web`)
```bash
cd apps/web
npm install
npx next dev             # http://localhost:3000
npx next build           # build de production
```
> Configurer `NEXT_PUBLIC_API_URL` pour pointer vers l'API backend.

### Service IA — FastAPI (`services/ai`)
```bash
cd services/ai
python -m venv .venv
source .venv/bin/activate  # Windows : .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
Tests :
```bash
python -m pytest
```

### Mobile — React Native via Expo (`apps/mobile`)
```bash
cd apps/mobile
bun install              # ou npm install
bun run typecheck        # TypeScript strict
bun test                 # Jest + React Native Testing Library
bunx expo start --lan    # serveur de dev avec QR code LAN
```
> Ouvrir **Expo Go** sur l'iPhone (même Wi-Fi) et scanner le QR code.
> L'URL par défaut ressemble à `exp://192.168.1.69:8081`.

---

## Sécurité backend (production)
- **JWT** : `JWT_ACCESS_SECRET` et `JWT_REFRESH_SECRET` obligatoires en production.
- **TypeORM** : `DB_SYNCHRONIZE=false` en production + `migrationsRun=true`.
- **CORS** : restreint aux origines listées dans `CORS_ORIGIN`.
- **Healthcheck** : endpoint public `GET /health` vérifiant la base de données.

Voir `apps/backend/.env.example` pour la liste complète des variables.

---

## CI/CD (à finaliser)
Pipeline cible (GitHub Actions) :
1. Lint (ESLint) + format (Prettier)
2. Tests backend unit + e2e
3. Build Next.js
4. Typecheck + tests mobile
5. Scan de sécurité des dépendances
6. Build EAS (mobile) sur demande

---

## Documentation
- Rapport de synthèse : [`docs/final_project_summary.md`](docs/final_project_summary.md)
- Feuille de route & phases : [`docs/roadmap.md`](docs/roadmap.md)
- Spécifications par phase : `docs/phase_<n>_spec.md`
- Conventions & vision : `.kiro/steering/*.md`
- Historique de nettoyage mobile : `apps/mobile/CLEANUP_REPORT.md`
