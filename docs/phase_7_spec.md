# Phase 7 — Web responsive, prévisions de vente & durcissement

## Objectif
Finaliser le MVP : interface **web Next.js responsive** (mobile↔PC, intégrée au design-system),
**moteur d'analytique et de prévision** des ventes côté backend, et **durcissement** sécurité
(en-têtes HTTP, rate limiting, validation stricte, RBAC).

### Critères de succès (DoD)
- **Builds de production** réussis : `next build` (web), `tsc` (backend), pytest (IA déjà vert).
- Tests verts : logique de prévision (unitaire), endpoints analytics (e2e), durcissement
  (en-têtes présents, rate limit actif).
- Web : pages responsives (login, tableau de bord, produits, assistant) consommant l'API.

## 1. Backend — Analytique & prévisions (`analytics`)
- **Logique pure** (`forecast.ts`, testée) :
  - `movingAverage(values, window)`,
  - `linearTrendForecast(values, horizon)` : régression linéaire (moindres carrés) sur
    l'historique journalier → prévisions, bornées ≥ 0,
  - `forecastSales(dailyTotals, horizon)` → `{ method, dailyAverageMinor, predictions[] }`.
- **Endpoints** (protégés, tenant-aware) :
  - `GET /analytics/dashboard` : ventes du jour (total + nombre), top produits (30 j),
    nombre de produits sous le seuil de stock.
  - `GET /analytics/sales-by-day?days=14` : séries journalières du CA.
  - `GET /analytics/forecast?days=7` : prévision du CA des prochains jours.

## 2. Durcissement (backend)
- **En-têtes HTTP** : `helmet` (CSP par défaut désactivée pour API JSON, autres en-têtes actifs).
- **Rate limiting** : `@nestjs/throttler` global (ex. 120 req/min/IP) pour limiter les abus.
- **Validation stricte** : `ValidationPipe` global (`whitelist` + `forbidNonWhitelisted` +
  `transform`) déjà en place ; confirmée.
- **RBAC** : `JwtAuthGuard` + `RolesGuard` globaux ; rôles vérifiés par endpoint.
- **Secrets** : via variables d'environnement (jamais en dur) — cf. steering sécurité.

## 3. Frontend Web (Next.js) — `apps/web/`
- **Stack** : Next.js 14 (App Router) + React + TypeScript, client-side rendering pour les
  données (aucune dépendance backend au build).
- **Design-system** : tokens partagés (`@opaysbiz/design-system`) — couleurs de marque,
  typographie, espacements — consommés via variables CSS.
- **Responsive** : mobile-first, mise en page fluide jusqu'au desktop large.
- **Pages** :
  - `/login` : authentification (téléphone + mot de passe) → stockage du token.
  - `/` (tableau de bord) : CA du jour, nombre de ventes, top produits, alertes stock,
    prévision 7 jours.
  - `/products` : liste et création de produits.
  - `/assistant` : poser une question à l'assistant IA.
- **Client API** (`lib/api.ts`) : wrapper `fetch` injectant le JWT, base `NEXT_PUBLIC_API_URL`.

## 4. Validation finale (monorepo)
- `next build` (web) ✓ · `tsc` (backend) ✓ · `pytest` (IA) ✓.
- Suites de tests unitaires + e2e backend ✓ ; tests Python ✓.

## 5. Hors périmètre (différé)
SSR/SEO avancé, tests e2e navigateur (Playwright), prévisions ML avancées (saisonnalité,
intervalles de confiance), agents IA autonomes (Phase 8 de la vision long terme).
