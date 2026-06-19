# OpaysBiz — Audit technique & fonctionnel complet (Phases 1 → 12)

> Audit factuel basé sur la lecture du code source réel du monorepo. Sauf mention contraire,
> les comportements décrits sont ceux effectivement implémentés et couverts par des tests.

## 0. Vue d'ensemble

| Composant | Stack | Rôle | État |
|-----------|-------|------|------|
| `apps/backend` | NestJS + TypeORM | API REST, métier, sync, abonnements, admin | Livré, testé |
| `apps/web` | Next.js 14.2.35 (App Router) | Landing publique + console commerçant/plateforme | Livré, buildé, E2E |
| `services/ai` | Python 3.11 + FastAPI | OCR, NLU vocal, assistant, scoring crédit | Livré, testé (mocks) |
| `apps/mobile` | Flutter (Riverpod, Drift) | App Android offline-first (auth, POS, sync) | Échafaudé + POS, testé |
| `packages/design-system` | Tokens CSS/TS | Charte partagée (teal `#0f2a36` / `#2a9d8f`) | Livré |
| `packages/shared-types` | TS | Contrats partagés | Livré |

Persistance : **sql.js** (SQLite WASM) en dev/test ; **PostgreSQL** en production via `DB_TYPE=postgres`
(bascule sans changement de code métier). Montants toujours en **entiers d'unité mineure**.

---

## 1. Backend & métier

### 1.1 Valorisation de stock (`stock/domain/valuation.ts`)
Logique **pure** sur une liste chronologique de mouvements (`IN`, `OUT`, `ADJUSTMENT`) :
- **FIFO** : file de lots `{qty, unitCost}`. Une sortie consomme les plus anciens lots ; le COGS
  cumule `take × unitCost`. Lève « Stock insuffisant » si la file est vide.
- **CMUP** (méthode par défaut) : maintient `(qty, value)` ; chaque sortie est valorisée au coût
  moyen courant `value/qty` (arrondi entier). Lève si la consommation dépasse la quantité.
- `currentQuantity()` : somme algébrique (les ajustements positifs comptent comme entrée, négatifs
  comme sortie). Sortie : `remainingQty`, `remainingValueMinor`, `cogsMinor`, `avgUnitCostMinor`.
- **Point d'attention** : un `IN` sans `unitCostMinor` est traité au coût 0 (FIFO) ou au coût moyen
  courant (CMUP, `fallback`). À border par validation si un import futur omet le coût.

### 1.2 Calcul de vente (`sales/domain/sale-calculator.ts`)
Pur et strict : quantité entière > 0, prix/remises entiers ≥ 0, devise unique. `lineTotal = qty ×
PU − remise ligne` borné à 0 ; `total = Σ lignes − remise globale` borné à 0 (jamais négatif via
`Money.clampZero()`). Toute entrée invalide lève une erreur explicite.

### 1.3 Transferts inter-boutiques (`transfers/transfers.service.ts`)
Machine à états **transactionnelle** (`DataSource.transaction`) :
- `create` : refuse source == destination, valide l'appartenance des 2 magasins au tenant et
  l'existence du produit ; statut initial `PENDING`.
- `ship` (PENDING → IN_TRANSIT) : vérifie le **stock disponible à la source**, **fige le coût
  moyen unitaire** (`getAvgUnitCostTx`) sur le transfert, enregistre une sortie `OUT`.
- `receive` (IN_TRANSIT → RECEIVED) : entrée `IN` à destination **au coût figé** (préserve la
  valorisation à travers le transfert).
- `cancel` : interdit si `RECEIVED`/`CANCELLED` ; si `IN_TRANSIT`, **restitue** le stock à la
  source. Intégrité garantie par la transaction.

### 1.4 Crédits clients (`credits/domain/credit-math.ts`)
- Statut dérivé : `OPEN` (rien payé) / `PARTIAL` / `PAID` (payé ≥ principal).
- `applyPayment` : montant entier > 0, **sur-paiement refusé** (le total payé ne peut dépasser le
  principal). `isOverdue` = non soldé **et** échéance dépassée. Sert l'agent de relance crédit.

### 1.5 Multi-tenant
Chaque requête dérive le `tenantId` **du JWT** via le décorateur `@TenantId()` (jamais d'un body
client). Tous les repositories filtrent par `tenantId` ; les jointures de validation (produit,
magasin) sont également bornées au tenant. L'isolation est vérifiée par des tests e2e dédiés.

### 1.6 Abonnements & feature gating (`subscriptions/`)
- **Catalogue** (`domain/plan.ts`, pur) : `FREE` (0 $, 1 boutique, 2 users, 0 clé API, aucune
  feature premium), `PRO` (29 $, 5/15/3, features `multi_store`, `ai_assistant`, `whatsapp`,
  `advanced_reports`), `ENTERPRISE` (99 $, illimité, **toutes** les features). `-1` = illimité.
- **Plan par défaut** : `ENTERPRISE` (pilote MVP) → absence de ligne d'abonnement ⇒ accès complet.
- **`FeatureGuard`** (global, après JwtAuth + Roles) : lit `@RequiresFeature(<clé>)` ; sans
  métadonnée → laisse passer (aucun accès BDD). Sinon résout `(plan, suspended)` du tenant : **403**
  si suspendu, **403** si la feature n'est pas incluse. Appliqué à : `ai`, `agents`, `whatsapp`,
  `api-keys`, `webhooks`, `credit-scoring`, `insurance`. Le **quota de boutiques** est vérifié à la
  création (`assertStoreQuota`), pas via une feature booléenne.
- **Super Admin / Platform Admin** (`platform-admin/`) : endpoints `@Roles(SUPER_ADMIN)` opérant
  **inter-tenant** (id en paramètre d'URL, jamais `@TenantId()`). **Invariant de sécurité** : le
  service ne lit **aucune** entité financière (ventes, CA, soldes) — uniquement des compteurs
  opérationnels (tenants, users, boutiques, répartition des plans, suspensions). Vérifié par test
  (la réponse ne contient aucun montant).

---

## 2. Sécurité & API

- **Chaîne de gardes globales** : `ThrottlerGuard` (120 req/min en prod ; quasi illimité en test) →
  `JwtAuthGuard` (Bearer ; routes ouvertes via `@Public()`) → `RolesGuard` (`@Roles`, RBAC 7 rôles)
  → `FeatureGuard` (licence/plan). En-têtes durcis par `helmet`. CORS activé (origine configurable
  via `CORS_ORIGIN`) pour permettre au web (origine distincte) d'appeler l'API.
- **Clés d'API** (`api-keys/domain/api-key.ts`) : format `opb_<48 hex>`, **hachées SHA-256**
  (`createHash('sha256')`), jamais stockées en clair ; le secret n'est renvoyé qu'à la création.
  `ApiKeyGuard` valide l'en-tête `x-api-key` (clé non révoquée), fixe le tenant de la requête et
  met à jour `lastUsedAt`. L'API publique machine est exposée sous `/api/v1/*`.
- **Webhooks sortants** (`webhooks/webhooks.service.ts`) : abonnements par tenant + liste
  d'événements. Sur `@OnEvent('sale.created')`, `dispatch` filtre les abonnements actifs concernés,
  crée une **livraison tracée** (`PENDING` → `SUCCESS`/`FAILED` avec `lastError`, `attempts`) et
  envoie via un `WebhookSender` injectable. Les livraisons sont cloisonnées par tenant.
- **Documentation** : Swagger/OpenAPI exposé sur **`/docs`** (Bearer + clé API documentés).
- **Validation d'entrée** : `class-validator` global (`whitelist`, `forbidNonWhitelisted`,
  `transform`). Requêtes via TypeORM (paramétrées, pas de concaténation SQL).

---

## 3. Synchronisation (offline-first)

### 3.1 Protocole (`sync/sync.service.ts`)
- **Push** (`POST /sync/push`) : traite un lot de changements typés. Produits/clients →
  **upsert avec fusion** ; ventes/mouvements → **insertion idempotente par `id`** (renvoie
  `skipped` si déjà présent). Réponse : `serverTime` + résultat par changement
  (`applied`/`skipped`/`conflict`, `conflictedFields`, `needsReview`).
- **Pull** (`GET /sync/pull?since=`) : renvoie les enregistrements modifiés depuis le curseur
  (`updatedAt`/`createdAt > since`), mouvements ordonnés par `seq`.

### 3.2 Résolution de conflits (`sync/domain/`)
- **Politique par entité** (`policy.ts`) : `sale` et `stock_movement` → `keep-both` (le stock dérive
  de la somme des mouvements, donc deux ventes simultanées = deux ventes) ; `product` et `customer`
  → `merge` champ-à-champ.
- **`mergeRecords`** (`merge.ts`) : **last-write-wins** au niveau enregistrement (le `updatedAt` le
  plus récent gagne ; **égalité → l'entrant gagne**, le client étant la source de vérité offline).
  Les champs réellement divergents sont remontés dans `conflictedFields`. Un `ADJUSTMENT` est marqué
  `needsReview` (alerte responsable, conforme à la règle métier « last-write-wins + alerte »).

### 3.3 Côté mobile (`apps/mobile/lib/core/sync/`)
`SyncClient` : `push`/`pull` via Dio + `syncIfOnline` opportuniste (détection réseau par
`connectivity_plus`, option `wifiOnly`). File locale persistée dans la table Drift `pending_sync`.

---

## 4. Intelligence artificielle (`services/ai`)

- **NLU vocal/texte** (`nlu.py`, pur) : `parse_sale_command` découpe la phrase sur « à »
  (quantité+produit | prix), retire les verbes d'amorce (« j'ai vendu »…), convertit les
  **nombres en lettres** français (`words_to_number`, 0–999 ; limite connue : ne gère pas
  « quatre-vingt »/« quatre-vingt-dix »), détecte la devise (franc/CDF/fc → CDF, sinon USD) et
  renvoie `{action, quantity, product, unit_price_minor, currency}`. Prix converti en unité mineure
  (× 100).
- **OCR factures** : derrière `OcrProvider` ; **PaddleOCR** en **import paresseux** (`config.py`,
  `AI_OCR_PROVIDER=real`), `MockOcrProvider` déterministe par défaut (aucun téléchargement de
  modèle en test/CI).
- **Assistant** : endpoint générique `POST /assistant/ask` (point d'extension LLM). L'assistant
  **métier** (accès aux données chiffrées du tenant) est porté côté NestJS.
- **Scoring micro-crédit** (`scoring.py` ↔ `credit-scoring/domain/credit-score.ts`) : algorithme
  **déterministe et explicable** (pas de boîte noire). Score 0..1000 = `floor(1000 × Σ(poids ×
  feature) × maturité + 0.5)` avec : régularité des ventes (0.30, `1 − CV`), tendance (0.20, 2nde
  vs 1re moitié), `1 − taux_retours` (0.15), `1 − rupture_stock` (0.15), taux de remboursement
  (0.20) ; maturité = `clamp01(mois_actifs/6)`. Grade A/B/C/D/E → bande de risque, plafond
  (`moyenne × multiplicateur de grade`) et durée. **Parité stricte** Python ↔ TS garantie par des
  **vecteurs canoniques figés** (V1=868/A, V2=323/E, V3=900/A), ce qui permet un scoring **identique
  hors-ligne** côté NestJS (`MockAiProvider`) et en ligne via le service IA (`HttpAiProvider`).

---

## 5. Application mobile (Flutter)

- **Architecture** : Clean Architecture (`data`/`domain`/`presentation`), state **Riverpod**,
  base locale **Drift** (tables `Products`, `Customers`, `StockMovements`, `Sales`, `PendingSync`),
  chiffrement cible **SQLCipher**, tokens via `flutter_secure_storage`. URL API configurable
  (`core/providers.dart`, défaut `http://10.0.2.2:3000` pour l'émulateur).
- **Authentification** (`features/auth`) : `AuthRepository` injectable (impl REST `POST /auth/login`
  + stockage du jeton) ; écran de connexion → redirige vers la caisse.
- **POS de vente locale** (`features/pos`) : `PosController` (StateNotifier) — catalogue local,
  panier, **enregistrement de vente offline-first** (calcul via `sale_calculator`, mise en file de
  sync) puis **déclenchement de synchronisation** via un `Synchronizer` injectable
  (`NetworkSynchronizer` → `SyncClient`). Repli déterministe si réseau indisponible.
- **Autres écrans** : financement (score IA + demande de crédit), assurance, pays/devise,
  abonnement (plan, quotas, features) — tous en offline-first avec stub déterministe.
- **État** : domaine et écrans clés implémentés et testés ; la persistance Drift est échafaudée
  (le POS actuel utilise un stockage mémoire + file pour la testabilité sans natif).

---

## 6. Bilan tests, compilation & qualité

### 6.1 Couverture (toutes vertes au dernier run)
| Suite | Volume | Portée |
|-------|--------|--------|
| Backend unitaires (jest) | **117** | domaines purs : vente, valorisation, sync (merge/policy), crédit, scoring, assurance, devises, pays, plans… |
| Backend e2e (jest, `--runInBand`) | **60** (13 suites) | auth/multi-tenant, ventes, multi-boutiques, sync, IA, agents/marketplace, API ouverte, services financiers, **admin & abonnements**, sécurité |
| Service IA (pytest) | **28** | NLU, OCR mock, scoring (parité + bornes + invalides) |
| Mobile (flutter test) | **16** + test d'intégration | calcul de vente, services financiers, abonnement ; `integration_test/app_test.dart` (login → vente offline → sync) |
| Web (Playwright) | **9** | landing (affichage/redirection/CTA), login, dashboard, assistant, tunnel public |
| Builds | ✅ | `tsc` backend, `next build` (14 routes), `flutter analyze` propre |

### 6.2 Faiblesses / dette technique à surveiller
1. **`synchronize: true` TypeORM** : pratique en dev/pilote, **dangereux en prod**. Passer à
   `DB_SYNCHRONIZE=false` + **migrations versionnées** dès la vraie mise en production.
2. **Performance des agrégats** : plusieurs services chargent des collections en mémoire puis
   agrègent en JS (dashboard, scoring features, valorisation par recomputation de tous les
   mouvements). À optimiser en SQL (`GROUP BY`, vues matérialisées, snapshots de stock) à l'échelle.
3. **Enforcement de la suspension** : appliqué uniquement sur les **routes gatées** (`FeatureGuard`).
   Une suspension « dure » sur **toutes** les routes nécessiterait un garde dédié (coût BDD/req).
4. **Webhooks** : envoi **synchrone** dans le flux de l'événement, `attempts` figé à 1, **pas de
   retry/backoff** ni de **signature HMAC** ni d'anti-rejeu. À durcir (file BullMQ, signature) avant
   ouverture à des tiers en production.
5. **Quotas partiels** : seul `maxStores` est réellement contrôlé ; `maxUsers`/`maxApiKeys` sont
   affichés mais non bloquants à la création.
6. **NLU** : couverture limitée (0–999, pas de 80/90), mono-ligne, pas de multi-produits ; suffisant
   pour le MVP, à étendre.
7. **Coûts de stock manquants** : un `IN` sans coût est valorisé à 0 (FIFO) — ajouter une validation
   stricte côté API si nécessaire.
8. **IA en production** : PaddleOCR/Whisper/LLM non installés par défaut (image légère) ; prévoir
   serveurs dédiés (GPU) et montage des modèles via stockage objet.
9. **Index BDD** : index présents par `tenantId` ; vérifier les index composites (`tenantId,
   productId`, `tenantId, createdAt`) sous PostgreSQL pour les requêtes analytiques.

### 6.3 Points forts
- Métier critique **isolé en logique pure et testé** (jamais délégué à l'IA en production).
- **Parité de scoring** Python ↔ TS garantie par vecteurs figés (offline-first cohérent).
- **Isolation multi-tenant** systématique via le JWT, vérifiée par tests.
- **Super Admin sans accès financier** garanti par construction **et** par test.
- Intégrité transactionnelle des transferts ; idempotence de la sync.
- Pipeline de validation multi-niveaux (unit, e2e, IA, Flutter, Playwright) + builds de production.

---

## 7. Conclusion
Les 12 phases forment un MVP **cohérent, testé et déployable** (Docker/Compose + guide KVM). Les
principaux chantiers avant une mise en production à l'échelle : **migrations PostgreSQL**,
**durcissement des webhooks** (retry + signature), **optimisation SQL des agrégats** et
**industrialisation des services IA**. Aucune anomalie bloquante détectée ; les limites relevées
sont des évolutions attendues, documentées et non régressives.
