# OpaysBiz — Rapport de synthèse finale du projet

> « Parlez. Vendez. Gérez. OpaysBiz s'occupe du reste. »

Ce document récapitule l'ensemble du cycle de développement d'OpaysBiz, de l'amorçage du
monorepo à la livraison des **12 phases**. Il décrit l'architecture, les interactions entre
composants, les mécanismes de sécurité, puis renvoie au guide de lancement (README racine) et
aux recommandations de mise en production.

---

## 1. Vue d'ensemble du produit

OpaysBiz est une plateforme SaaS de **gestion commerciale intelligente** pour les PME et
commerçants d'Afrique (RDC d'abord). Positionnement : un « système d'exploitation du commerce
africain ». Quatre piliers non négociables :

- **Offline-first** — le téléphone est la source de vérité ; l'app fonctionne 100 % sans réseau.
- **IA-first** — saisie vocale, OCR de factures, assistant conversationnel, agents autonomes.
- **WhatsApp-natif** — notifications, prise de commande, facturation, relances, catalogue.
- **Mobile-first + web responsive**, **français** d'abord, **Mobile Money**, **conforme OHADA**.

Principe directeur : **simplicité radicale** (vente en moins de 10 s, utilisable sans formation,
cible Android d'entrée de gamme, data et batterie limitées).

---

## 2. Bilan des 12 phases livrées

| Phase | Contenu | Statut |
|-------|---------|--------|
| 1 | Socle backend & domaine métier cœur (produits, stock, ventes, valorisation FIFO/CMUP) | ✅ |
| 2 | Auth JWT (access+refresh, OTP), multi-tenant isolé, factures PDF, OpenAPI | ✅ |
| 3 | Sync offline-first (backend) + app mobile Flutter (Drift/SQLCipher) | ✅ |
| 4 | Multi-boutiques, transferts inter-magasins, employés, crédits clients | ✅ |
| 5 | WhatsApp & notifications (relances crédit, résumé patron) — provider `log` | ✅ |
| 6 | IA (FastAPI) : saisie vocale (NLU FR), OCR factures, assistant + intégration NestJS | ✅ |
| 7 | Web Next.js responsive, prévisions de vente, durcissement (helmet, throttler) | ✅ |
| 8 | Agents IA autonomes (Recouvrement, Conseiller, Commercial) + Marketplace B2B | ✅ |
| 9 | Tunnels de commande WhatsApp + Agent Convertisseur + liens de commande publics | ✅ |
| 10 | API ouverte : clés d'API (hachées), webhooks sortants, Swagger `/docs` | ✅ |
| 11 | Services financiers : micro-crédit (scoring IA), micro-assurance, multi-pays/devises | ✅ |
| 12 | Espace Admin & Abonnements : Merchant Admin, Super Admin, feature flagging | ✅ |

**Couverture de tests cumulée** : backend NestJS (~117 tests unitaires + ~60 e2e), service IA
(pytest), web Next.js (build de production), mobile Flutter (`flutter analyze` propre + tests
de domaine). Plus de 200 tests cumulés sur l'ensemble du monorepo.

---

## 3. Architecture globale

```
                         ┌─────────────────────────────┐
                         │  Clients                     │
                         │  • Mobile Flutter (Android)  │
                         │  • Web Next.js (responsive)  │
                         │  • API tierces (clés d'API)  │
                         │  • WhatsApp (clients finaux) │
                         └──────────────┬──────────────┘
                                        │ HTTPS / REST (JWT ou x-api-key)
                                        ▼
                         ┌─────────────────────────────┐
                         │  Backend NestJS (API REST)   │
                         │  Gardes globales :           │
                         │  Throttler → JwtAuth →       │
                         │  Roles → Feature             │
                         │  Modules par domaine métier  │
                         └───┬───────────────┬──────────┘
                             │               │
              REST interne   │               │  SQL (TypeORM)
                  (HTTP)      ▼               ▼
              ┌──────────────────┐   ┌────────────────────────┐
              │ Service IA       │   │ PostgreSQL (prod)       │
              │ FastAPI (Python) │   │ / SQLite sql.js (dev)   │
              │ OCR / Vocal /    │   │ Multi-tenant, JSONB     │
              │ Assistant /      │   └────────────────────────┘
              │ Scoring crédit   │
              └──────────────────┘
                                        ▲
                                        │ sync bidirectionnelle (offline-first)
                         ┌──────────────┴──────────────┐
                         │ SQLite locale (Drift,        │
                         │ chiffrée SQLCipher) sur le   │
                         │ téléphone = source de vérité │
                         └─────────────────────────────┘
```

### 3.1 Backend — NestJS (`apps/backend`)
- **Modularité par domaine métier** (SOLID) : `products`, `stock`, `sales`, `customers`,
  `invoices`, `auth`, `sync`, `stores`, `transfers`, `employees`, `credits`, `credit-scoring`,
  `insurance`, `reference`, `notifications`, `ai`, `analytics`, `agents`, `marketplace`,
  `whatsapp`, `order-links`, `api-keys`, `webhooks`, `subscriptions`, `platform-admin`.
- **Logique métier critique isolée et testée** : valorisation de stock (FIFO/CMUP), calcul de
  vente, scoring crédit, primes d'assurance, conversion multi-devises — sous forme de **domaine
  pur** (sans dépendance framework) avec tests unitaires. Le métier critique n'est jamais
  délégué à l'IA en production.
- **Persistance** : TypeORM. En dev/test, SQLite via **sql.js** (pur JS/WASM, sans natif ni
  Docker). En production, bascule vers **PostgreSQL** sans changer le code métier.
- **Montants** : toujours en **entiers d'unité mineure** (centimes), conforme OHADA ; devises
  sans centime (XOF/XAF) gérées explicitement.

### 3.2 Web — Next.js (`apps/web`)
- App Router, responsive desktop ↔ mobile. Client API centralisé (`lib/api.ts`) qui injecte le
  JWT et cible `NEXT_PUBLIC_API_URL`. Pages : tableau de bord, produits, assistant, financement,
  **admin** (abonnement), **plateforme** (Super Admin), développeurs, paramètres, et la route
  **publique** `/order/[linkId]` (formulaire de commande sans authentification).

### 3.3 Service IA — FastAPI (`services/ai`)
- Microservices indépendants derrière des interfaces d'abstraction côté NestJS
  (`OcrProvider`, `SttProvider`, assistant, scoring). Modèles interchangeables et **paresseux**
  (PaddleOCR/Whisper importés à la demande ; providers mock par défaut en test pour éviter les
  téléchargements lourds).
- Héberge le **scoring micro-crédit déterministe et explicable**, répliqué à l'identique côté
  NestJS (parité testée sur vecteurs canoniques) pour fonctionner aussi hors-ligne.

### 3.4 Mobile — Flutter (`apps/mobile`)
- **Clean Architecture** (`data` / `domain` / `presentation`), state management Riverpod,
  modèles immuables. Base locale **SQLite chiffrée (Drift/SQLCipher)** = source de vérité.
  Tokens stockés via `flutter_secure_storage`. Repositories **offline-first** (appel REST puis
  repli déterministe local).

### 3.5 Packages partagés (`packages`)
- `design-system` : tokens UI partagés mobile ↔ web. `shared-types` : contrats/DTO/types.

---

## 4. Interactions entre composants

### 4.1 API REST (clients ↔ backend)
Mobile et web consomment l'API REST NestJS. Authentification par **JWT** (`Authorization:
Bearer`) ; les intégrations tierces utilisent une **clé d'API** (`x-api-key`). Le contrat est
publié en **OpenAPI/Swagger** (`/docs`).

### 4.2 Synchronisation offline-first (mobile ↔ backend)
- Toutes les opérations s'enregistrent **d'abord en local**, instantanément. Les modifications
  sont mises en **file de sync persistante**.
- À la détection réseau : **upload** des modifs locales d'abord, puis **download** des mises à
  jour serveur. Batching + compression Gzip pour économiser la data.
- **Résolution de conflits** par règle métier : ventes → conserver les deux ; ajustement stock →
  last-write-wins + alerte ; fiche produit → merge des champs ; crédits → conserver les deux +
  alerte. Priorisation des ventes/mouvements de stock sur les rapports.

### 4.3 WhatsApp (clients finaux ↔ backend)
- Abstraction **`WhatsAppProvider`** : OpenWA en proto de dev, **Business API** officielle en
  cible — bascule sans toucher au métier. Notifications sortantes via une **outbox** avec retry.
- **Tunnels de commande** : un message en langage naturel est parsé et rapproché du catalogue,
  créant un **brouillon** que le commerçant confirme en un clic → vente. Un **lien de commande
  public** partageable ouvre un formulaire web qui crée une commande en attente.

### 4.4 Calcul du score de micro-crédit (backend ↔ IA)
- Le backend agrège les **features** du tenant (régularité et tendance des ventes, taux de
  retours, ruptures de stock, taux de remboursement, ancienneté).
- Le score (0..1000), le grade (A–E), la bande de risque, le plafond et la durée sont calculés
  par un **algorithme déterministe et explicable** (somme pondérée de facteurs normalisés ×
  facteur de maturité, arrondi demi-supérieur).
- La **même formule** est implémentée côté service IA (Python) et côté NestJS (TypeScript pur),
  garantissant un score **identique en ligne et hors-ligne** (parité vérifiée par tests partagés).

---

## 5. Mécanismes clés de sécurité

- **Isolation multi-tenant stricte** : chaque requête dérive le `tenantId` du **JWT**
  (`@TenantId()`), jamais d'une entrée client. Toutes les requêtes de données sont filtrées par
  tenant ; l'isolation est vérifiée par tests (tentative d'accès cross-tenant = échec attendu).
- **RBAC à 7 rôles** : `SUPER_ADMIN`, `PROPRIETAIRE`, `GESTIONNAIRE`, `CAISSIER`, `MAGASINIER`,
  `COMPTABLE`, `COMMERCIAL`. Appliqué par `RolesGuard` via `@Roles(...)`.
- **Gardes globales chaînées** : `ThrottlerGuard` (rate limiting) → `JwtAuthGuard`
  (authentification, routes ouvertes via `@Public()`) → `RolesGuard` (autorisation) →
  `FeatureGuard` (licence/plan).
- **Feature gating / licensing** : `@RequiresFeature(...)` + `FeatureGuard` restreignent les
  fonctionnalités payantes (IA, WhatsApp, API publique, agents, services financiers, webhooks,
  multi-boutiques) selon le plan Free/Pro/Enterprise. Le **frontend reflète** le gating
  (masquage/upsell) mais le **backend reste la source de vérité**.
- **Protection du Super Admin vis-à-vis des données financières** : les endpoints `/platform/*`
  sont réservés au `SUPER_ADMIN` et **n'exposent aucune donnée financière** des tenants (CA,
  ventes, montants, soldes). Garanti **par construction** (le service plateforme ne lit aucune
  entité financière) **et vérifié par test e2e** (la réponse ne contient aucun montant).
- **Chiffrement** : TLS 1.3 en transit (cible prod) ; AES-256 au repos (cible) ; base locale
  mobile chiffrée **SQLCipher** ; tokens mobiles dans `flutter_secure_storage`.
- **Pratiques** : OWASP Top 10 (A01/A02/A07), requêtes paramétrées (jamais de concaténation
  SQL), validation stricte des entrées (`class-validator`), clés d'API **hachées** (SHA-256),
  webhooks à vérification de signature/idempotence (anti-double-paiement), en-têtes `helmet`.
- **IA & données** : privacy-by-design ; protection contre le prompt injection ; aucune donnée
  d'un tenant exposée dans les réponses d'un autre ; conformité RGPD/OHADA.

---

## 6. Guide de lancement & mise en production

- **Démarrage local** de chaque composant : voir le **README racine** (`README.md`) — section
  « Démarrage rapide ».
- **Recommandations de mise en production** : voir le **README racine** — section « Vers la
  production » (CI/CD, PostgreSQL managé, déploiement Docker/Kubernetes, serveurs IA).

---

## 7. Limites connues & suites possibles
- Providers externes encore en mode proto/mock par défaut (WhatsApp `log`, IA mock en test,
  billing forfaitaire) — abstractions prêtes pour bascule en V2 (Business API, Lago, modèles réels).
- Facturation réelle des abonnements (paiement, proration, essais) et enforcement de la
  suspension sur **toutes** les routes : hors périmètre MVP (documenté).
- Langues locales complètes (lingala/swahili/tshiluba) : préparées, non finalisées.
- Modèles IA lourds non committés : à monter via stockage objet / volume en production.
