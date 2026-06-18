# Phase 2 — Authentification JWT, multi-tenant & factures PDF

## Objectif
Sécuriser et compléter l'API : authentification JWT (access + refresh), **isolation stricte
multi-tenant** vérifiée par tests, et génération de **factures PDF** à numérotation séquentielle
par tenant.

### Critères de succès (Definition of Done)
- `npm run build` passe.
- Tests verts. En particulier :
  - **Sécurité auth** : routes protégées inaccessibles sans token valide ; refresh fonctionnel ;
    mauvais mot de passe rejeté.
  - **Cloisonnement** : un utilisateur du tenant A ne peut JAMAIS lire/modifier une ressource
    du tenant B (test d'isolation → 404, jamais 200).
  - **Facture PDF** : le fichier généré est un PDF valide (entête `%PDF`), non vide, avec
    `Content-Type: application/pdf`.

## 1. Authentification

### Modèle
- **Tenant** : `id`, `name` (l'entreprise/commerçant), timestamps.
- **User** : `id`, `tenantId`, `name`, `phone` (unique global), `passwordHash`, `role`, timestamps.

### Rôles (RBAC — 7 rôles)
`SUPER_ADMIN`, `PROPRIETAIRE`, `GESTIONNAIRE`, `CAISSIER`, `MAGASINIER`, `COMPTABLE`,
`COMMERCIAL`. À l'inscription, le premier utilisateur crée son tenant et devient `PROPRIETAIRE`.

### Flux & endpoints (publics sauf mention)
- `POST /auth/register` — `{ businessName, name, phone, password }` → crée tenant + user
  PROPRIETAIRE, retourne `{ accessToken, refreshToken, user }`.
- `POST /auth/login` — `{ phone, password }` → `{ accessToken, refreshToken }`.
- `POST /auth/refresh` — `{ refreshToken }` → `{ accessToken }`.
- `GET /auth/me` — (protégé) profil de l'utilisateur courant.

### Jetons
- **Access token** : JWT signé `JWT_ACCESS_SECRET`, TTL court (15 min), payload
  `{ sub: userId, tenantId, role, phone }`.
- **Refresh token** : JWT signé `JWT_REFRESH_SECRET` (secret distinct), TTL long (30 j).
- Mots de passe hachés avec **bcrypt** (bcryptjs, pur JS — pas de compilation native).

### Garde-fous
- `JwtAuthGuard` global ; routes ouvertes marquées `@Public()`.
- `RolesGuard` : `@Roles(...)` restreint l'accès selon le rôle.
- Décorateurs `@CurrentUser()` et `@TenantId()` exposent le contexte authentifié.

## 2. Isolation multi-tenant
- **Toutes** les entités métier portent une colonne `tenantId` : `products`, `customers`,
  `stock_movements`, `sales`, `sale_lines`, `invoices`.
- **Toutes** les requêtes des services sont filtrées par `tenantId` issu du JWT (jamais d'un
  paramètre client). Un `findOne` cross-tenant retourne **404** (la ressource « n'existe pas »
  pour ce tenant) — pas de fuite d'existence.
- Le `tenantId` n'est jamais accepté depuis le corps/URL d'une requête : il provient
  exclusivement du token authentifié.

## 3. Factures PDF
### Modèle
- **Invoice** : `id`, `tenantId`, `number` (séquentiel par tenant), `saleId`, `customerId?`,
  `currency`, `subtotalMinor`, `discountMinor`, `totalMinor`, `issuedAt`.
- **Numérotation** : séquentielle et sans trou **par tenant**, via une table compteur
  `invoice_counters` (`tenantId`, `lastNumber`) incrémentée dans une transaction.
  Format : `INV-<ANNEE>-<6 chiffres>` (ex. `INV-2025-000001`).

### Endpoints (protégés)
- `POST /invoices` — `{ saleId }` → crée la facture à partir d'une vente du tenant
  (vente inaltérable ; la facture fige les montants).
- `GET /invoices` — liste des factures du tenant.
- `GET /invoices/:id` — détail (métadonnées).
- `GET /invoices/:id/pdf` — flux **application/pdf** (généré avec **pdfkit**, pur JS).

### Génération PDF
- Bibliothèque **pdfkit** (pas de navigateur, pas de Chromium → testable et léger).
- Contenu : entête OpaysBiz, numéro & date, client, lignes (produit, qté, PU, total),
  sous-total, remise, total, devise.

## Impacts sur la Phase 1
- Les entités et services `products`, `stock`, `customers`, `sales` deviennent **tenant-aware**
  (ajout de `tenantId`, filtrage systématique).
- Les endpoints existants exigent désormais un token (sauf `/health` et `/auth/*`).
- Les tests e2e de la Phase 1 sont adaptés pour s'authentifier d'abord.

## Stack ajoutée
`@nestjs/jwt`, `bcryptjs`, `pdfkit` (+ types). Pas de dépendance native ni de Docker.
