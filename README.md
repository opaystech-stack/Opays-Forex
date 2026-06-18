# OpaysBiz

> Parlez. Vendez. Gérez. OpaysBiz s'occupe du reste.

Plateforme SaaS de **gestion commerciale intelligente** pour les PME et commerçants de RDC.
Mobile-first, offline-first, IA-first, WhatsApp-natif.

## Piliers
- **Offline-first** — fonctionne 100% sans Internet, sync transparente.
- **IA-first** — saisie vocale, OCR de factures, assistant conversationnel, agents.
- **WhatsApp-natif** — notifications, commandes, factures, relances, catalogue.

## Structure du monorepo
```
apps/
  mobile/      Flutter (Android, offline-first)
  web/         Next.js (responsive desktop + mobile)
  backend/     NestJS (API REST, sync, providers)
services/
  ai/          Python FastAPI (OCR PaddleOCR, vocal Whisper, assistant LLM+RAG)
packages/
  design-system/   Tokens UI partagés mobile ↔ web
  shared-types/    Contrats / types partagés
docs/          Documentation technique
.kiro/         Configuration agent (steering, hooks, specs)
```

## Prérequis
- Node.js 20+ (détecté : v24.15.0) · npm
- Python 3.11+ (détecté : 3.11.6)
- Flutter SDK (à installer) · Docker Desktop (à installer)

## Démarrage
Le projet est en cours d'amorçage. Chaque sous-projet contient un README avec ses commandes
de génération et d'exécution. Voir `apps/*/README.md` et `services/ai/README.md`.

## Périmètre
MVP en **3 mois / 3 phases** (voir `.kiro/steering/product.md`). Architecture extensible
vers la vision long terme, mais seul le MVP est construit pour l'instant.

## Statut
🚧 Amorçage de l'environnement — aucune fonctionnalité métier implémentée à ce stade.
