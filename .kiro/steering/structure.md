# OpaysBiz — Structure & conventions

## Monorepo
```
opaysbiz/
├── apps/
│   ├── mobile/        # Flutter (Android d'abord, offline-first)
│   ├── web/           # Next.js (responsive desktop + mobile)
│   └── backend/       # NestJS (API REST, sync, PDF, providers WhatsApp/Billing)
├── services/
│   └── ai/            # Python FastAPI : ocr (PaddleOCR), voice (Whisper), assistant (LLM+RAG)
├── packages/
│   ├── design-system/ # Tokens UI partagés mobile ↔ web (couleurs, typo, espacement)
│   └── shared-types/  # Contrats OpenAPI / DTO / types partagés
├── docs/              # Documentation technique du projet
├── .kiro/             # steering, hooks, specs, settings (config agent)
└── (configs racine : package.json workspaces, .gitignore, .editorconfig, etc.)
```

## Conventions de nommage
- Dossiers/fichiers : `kebab-case` (TS/Dart : fichiers en `snake_case` pour Dart, `kebab-case` pour TS).
- Branches git : `feat/...`, `fix/...`, `chore/...`, `docs/...`.
- Commits : format conventionnel — `feat(ventes): ...`, `fix(sync): ...`.
- Variables d'environnement : `SCREAMING_SNAKE_CASE`, jamais commitées (voir `.env.example`).

## Architecture applicative
- **Mobile (Flutter)** : Clean Architecture — couches `data / domain / presentation`,
  state management Riverpod ou BLoC, modèles immuables (Freezed).
- **Backend (NestJS)** : modules par domaine métier (products, stock, sales, customers,
  invoices, users, sync, whatsapp, ...). Un module = responsabilité claire (SOLID).
- **IA (FastAPI)** : un service par capacité (`ocr-service`, `voice-service`, `assistant-service`),
  isolés derrière des interfaces côté backend.

## Multi-tenant
Isolation stricte des données par tenant (commerçant) ET par magasin. Aucune donnée d'un
tenant/magasin ne doit jamais être accessible depuis un autre. Prévoir Row-Level Security.

## Règles de découpage
- Le métier critique (stock, valorisation FIFO/CMUP, conflits de sync, calculs financiers)
  reste explicite, testé, et NON délégué à de l'IA en production.
- Les intégrations externes (WhatsApp, Mobile Money, billing, modèles IA) passent toujours
  par une interface d'abstraction.
