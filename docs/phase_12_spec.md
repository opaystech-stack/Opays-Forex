# Phase 12 — Espace Admin & Abonnements

## Objectif
Doter OpaysBiz d'une couche d'**administration** et d'une gestion d'**abonnements / licences**
permettant de commercialiser la plateforme en SaaS multi-paliers. Trois chantiers :

1. **Merchant Admin** — le Propriétaire/Gestionnaire d'un tenant gère ses boutiques, ses employés
   (et leurs rôles par magasin), la configuration des agents IA et **son abonnement**.
2. **Super Admin / Platform Admin** — l'équipe OpaysBiz pilote tous les tenants, consulte des
   statistiques globales et gère les plans/abonnements. **RAPPEL SÉCURITÉ** : le Super Admin n'a
   **PAS** accès aux données financières des commerces (chiffre d'affaires, ventes, montants).
3. **Feature Flagging / Licensing** — restreindre les fonctionnalités payantes (IA, WhatsApp, API
   publique, agents, services financiers, webhooks, multi-boutiques) selon le plan
   (**Free / Pro / Enterprise**), côté **NestJS** (`FeatureGuard` + `@RequiresFeature`) **ET**
   côté **frontend** (masquage/upsell, le backend restant la source de vérité).

### Critères de succès (DoD)
- `npm run build` (backend + web) passe ; suites jest unitaires + e2e vertes.
- Un tenant sur le plan **FREE** reçoit **403** sur une route gatée (ex. agents IA) ; le même
  tenant passé en **ENTERPRISE** reçoit **200** (gating prouvé par test e2e).
- Un **SUPER_ADMIN** liste les tenants et des stats globales **sans aucune donnée financière**
  (aucun montant de vente/CA exposé) — vérifié par test.
- Un tenant **non SUPER_ADMIN** reçoit **403** sur les endpoints `/platform/*` (cloisonnement).
- La gestion d'abonnement (consultation du plan, changement de plan) fonctionne pour le
  Propriétaire et reflète l'usage (nombre de boutiques/utilisateurs) et les quotas.

---

## 1. Catalogue de plans & features (domaine pur — `apps/backend/src/subscriptions/domain`)

### 1.1 Clés de fonctionnalités (`feature.ts`)
`FeatureKey` (énumération de chaînes) :

| Clé | Capacité |
|-----|----------|
| `multi_store` | Multi-boutiques (au-delà de la 1re) |
| `ai_assistant` | Assistant conversationnel IA |
| `ai_agents` | Agents IA autonomes |
| `whatsapp` | Canal WhatsApp & tunnels de commande |
| `public_api` | Clés d'API & API publique |
| `webhooks` | Webhooks sortants |
| `financial_services` | Micro-crédit & micro-assurance |
| `advanced_reports` | Prévisions & analytics avancés |

Les capacités cœur (produits, stock, ventes, clients, factures, tableau de bord) ne sont **pas**
gatées : elles sont disponibles sur tous les plans (pilier « simplicité radicale »).

### 1.2 Catalogue de plans (`plan.ts`, logique pure et testée)
`PlanDefinition` : `code`, `name`, `priceMonthlyMinor`, `currency`, `features: FeatureKey[]`,
`maxStores`, `maxUsers`, `maxApiKeys` (`-1` = illimité).

| Plan | Prix/mois | Features incluses | maxStores | maxUsers | maxApiKeys |
|------|-----------|-------------------|-----------|----------|------------|
| **FREE** | 0 USD | (cœur uniquement) | 1 | 2 | 0 |
| **PRO** | 2900 (29 USD) | multi_store, ai_assistant, whatsapp, advanced_reports | 5 | 15 | 3 |
| **ENTERPRISE** | 9900 (99 USD) | toutes | -1 | -1 | -1 |

Fonctions pures :
- `getPlan(code): PlanDefinition` — erreur si code inconnu.
- `listPlans(): PlanDefinition[]`.
- `planIncludesFeature(plan, feature): boolean`.
- `isWithinQuota(used, limit): boolean` — `limit === -1` ⇒ toujours vrai.

> **Plan par défaut (MVP pilote)** : `ENTERPRISE`. Les tenants existants et les nouvelles
> inscriptions démarrent sur ENTERPRISE (accès complet pendant le pilote 3 mois). Le gating est
> pleinement fonctionnel et se vérifie en changeant de plan. La facturation réelle (multi-paliers
> Lago) reste **hors périmètre** (abstraction `BillingProvider` différée en V2).

---

## 2. Abonnements (`apps/backend/src/subscriptions/`)

### 2.1 Entité
`SubscriptionEntity` : `tenantId` (PK), `planCode`, `status` (`ACTIVE|SUSPENDED`),
`startedAt`, `currentPeriodEnd` (nullable), `updatedAt`. Absence de ligne ⇒ plan par défaut.

### 2.2 Service (`subscriptions.service.ts`)
- `getPlanCode(tenantId): Promise<string>` — code du plan courant (ou défaut).
- `getPlan(tenantId): Promise<PlanDefinition>`.
- `resolve(tenantId): Promise<{ plan, suspended }>` — lit le statut du tenant + le plan (utilisé
  par `FeatureGuard`).
- `getOverview(tenantId): Promise<{ planCode, plan, status, usage, currentPeriodEnd }>` — `usage`
  agrège le nombre de boutiques et d'utilisateurs du tenant.
- `changePlan(tenantId, planCode): Promise<...>` — valide le code, upsert la ligne.
- `assertStoreQuota(tenantId): Promise<void>` — utilisé à la création de boutique.

### 2.3 Feature gating
- Décorateur `@RequiresFeature(feature: FeatureKey)` (`feature.decorator.ts`).
- `FeatureGuard` (`feature.guard.ts`) — garde **globale**, enregistrée **après** `JwtAuthGuard`
  et `RolesGuard`. Comportement :
  - pas de métadonnée `@RequiresFeature` ⇒ autorise (aucun accès BDD) ;
  - sinon lit `req.user.tenantId`, résout plan + suspension ;
  - tenant **suspendu** ⇒ `ForbiddenException` ; plan **n'inclut pas** la feature ⇒
    `ForbiddenException` (message explicite invitant à upgrader) ; sinon autorise.

### 2.4 Endpoints abonnement (JWT)
- `GET /subscription/plans` ⇒ catalogue (tout utilisateur authentifié).
- `GET /subscription` ⇒ aperçu du tenant (plan, statut, usage, quotas).
- `POST /subscription/change` `{ planCode }` ⇒ changement de plan (rôle Propriétaire).
  Endpoint **non gaté** (toujours accessible pour permettre l'upgrade depuis FREE).

### 2.5 Application de `@RequiresFeature` aux contrôleurs premium existants
- `ai.controller` (assistant) ⇒ `ai_assistant`.
- `agents.controller` ⇒ `ai_agents`.
- `whatsapp.controller` ⇒ `whatsapp`.
- `api-keys.controller` (gestion des clés, pas l'API publique machine) ⇒ `public_api`.
- `webhooks.controller` ⇒ `webhooks`.
- `credit-scoring.controller` + `insurance.controller` ⇒ `financial_services`.
- Création de boutique : quota `maxStores` (pas une feature booléenne) via `assertStoreQuota`.

---

## 3. Super Admin / Platform Admin (`apps/backend/src/platform-admin/`)

### 3.1 Rôle & accès
Tous les endpoints `@Roles(Role.SUPER_ADMIN)`. Les contrôleurs **n'utilisent jamais**
`@TenantId()` (le Super Admin opère **inter-tenant**) : l'identifiant de tenant vient des
paramètres d'URL. Un utilisateur non SUPER_ADMIN reçoit **403** (RolesGuard).

> Les comptes SUPER_ADMIN sont provisionnés hors inscription publique (l'inscription crée
> toujours un PROPRIETAIRE). Au MVP : seeding optionnel via variables d'environnement
> `SUPER_ADMIN_PHONE` / `SUPER_ADMIN_PASSWORD` (sinon aucun compte n'est créé). En test, un
> jeton SUPER_ADMIN est signé directement avec `ACCESS_SECRET`.

### 3.2 Données exposées — SANS données financières
`PlatformTenantView` : `id`, `name`, `status`, `planCode`, `userCount`, `storeCount`,
`createdAt`. **Aucun** champ de chiffre d'affaires, vente, montant ou solde n'est calculé ni
renvoyé (le service ne lit jamais `SaleEntity`, `InvoiceEntity`, `CreditEntity`).

### 3.3 Endpoints
- `GET /platform/stats` ⇒ `{ tenantCount, userCount, storeCount, suspendedCount,
  planDistribution: { FREE, PRO, ENTERPRISE } }`.
- `GET /platform/tenants` ⇒ `PlatformTenantView[]`.
- `POST /platform/tenants/:id/plan` `{ planCode }` ⇒ change le plan d'un tenant.
- `POST /platform/tenants/:id/suspend` ⇒ `status = SUSPENDED` (bloque les routes gatées du tenant).
- `POST /platform/tenants/:id/activate` ⇒ `status = ACTIVE`.

### 3.4 Statut de tenant
`TenantEntity` reçoit un champ `status` (`ACTIVE|SUSPENDED`, défaut `ACTIVE`). La suspension est
appliquée par `FeatureGuard` sur les routes gatées (enforcement complet sur toutes les routes :
hors périmètre MVP, documenté).

---

## 4. Frontend Web (`apps/web/`)

### 4.1 Client API (`lib/api.ts`)
Ajouts : `listPlans()`, `getSubscription()`, `changePlan(planCode)`, et pour le Super Admin
`platformStats()`, `platformTenants()`, `platformSetPlan(id, planCode)`,
`platformSuspend(id)`, `platformActivate(id)`. Types `PlanDefinition`, `SubscriptionOverview`,
`PlatformTenant`, `PlatformStats`.

### 4.2 Pages
- `/admin` (Merchant Admin) : carte d'abonnement (plan courant, statut, usage vs quotas),
  catalogue des plans avec bouton **Changer de plan**, et liste des fonctionnalités incluses
  (gating reflété : fonctionnalités non incluses grisées avec invitation à upgrader).
- `/platform` (Super Admin) : stats globales (cartes), tableau des tenants avec actions
  (changer de plan, suspendre/réactiver). **Aucune** colonne financière.
- Navigation : liens « Admin » et « Plateforme » dans le layout.

## 5. Frontend Mobile (`apps/mobile/` — Flutter)
Écran d'échafaudage `subscription` (Clean Architecture cohérente avec l'existant) :
- `domain/subscription.dart` : modèles immuables (`PlanDefinition`, `SubscriptionOverview`).
- `data/subscription_repository.dart` : appel REST `GET /subscription` + `POST /subscription/change`,
  avec repli offline (stub déterministe) — aucune fonctionnalité ne dépend du réseau.
- `presentation/subscription_screen.dart` : affichage du plan, de l'usage et des plans
  disponibles. Tuile de navigation ajoutée à l'accueil. Test widget de base.
- Validation : `flutter analyze` propre + `flutter test`.

## 6. Sécurité & conformité
- Tous les endpoints sous JWT + RBAC ; `/platform/*` strictement `SUPER_ADMIN`.
- **Super Admin sans données financières** : invariant vérifié par test (la réponse ne contient
  aucun montant) et par construction (le service platform ne lit pas les entités financières).
- Cloisonnement multi-tenant inchangé : les endpoints merchant dérivent le tenant du JWT
  (`@TenantId()`), jamais d'une entrée client.
- Le gating frontend est **cosmétique** : la source de vérité reste `FeatureGuard` côté backend.
- Validation `class-validator` stricte sur tous les DTO (`planCode` borné aux codes connus).

## 7. Hors périmètre (différé)
Facturation réelle et paiement des abonnements (Lago, Mobile Money), proration, périodes d'essai
automatiques, enforcement de la suspension sur **toutes** les routes (au MVP : routes gatées),
rôles distincts par magasin pour un même utilisateur (préparé via `employees.storeId`, non
généralisé au modèle d'identité), facturation à l'usage / dépassement de quota payant.

## 8. Stratégie de tests
- **Backend (jest, unit)** : `plan.spec.ts` (catalogue, features, quotas, codes invalides).
- **Backend (jest, e2e)** `admin-subscriptions.e2e-spec.ts` :
  1. plan par défaut = ENTERPRISE ⇒ route gatée (agents) accessible (200) ;
  2. passage en FREE ⇒ même route gatée ⇒ 403 ; retour ENTERPRISE ⇒ 200 ;
  3. `GET /subscription` reflète plan + usage ;
  4. SUPER_ADMIN : `GET /platform/stats` et `/platform/tenants` ⇒ 200 **sans montant financier** ;
  5. non SUPER_ADMIN sur `/platform/*` ⇒ 403 ;
  6. SUPER_ADMIN change le plan d'un tenant et le suspend ⇒ tenant suspendu bloqué (403) sur
     route gatée, réactivation ⇒ 200.
