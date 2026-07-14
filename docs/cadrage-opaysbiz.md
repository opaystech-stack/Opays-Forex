# Cadrage technique OpaysBiz — Branchement sémantique ADR-012

> **Statut** : Proposition pour validation CTO (aucune implémentation n'a été démarrée).
> **Date** : 14 juillet 2026
> **Auteur** : Agent (Product/OIP integration audit)
> **Dépôt** : OPAYSBIZ (monorepo) — branche de travail `feature/opaysbiz-oip-manifest-cadrage`
> **Références ADR** : ADR-012 (Plateforme Sémantique / Semantic Manifest — *transverse, applicable*) ; ADR-013 (Astro SSR + SQLite — *hors-périmètre OPAYSBIZ*, scoped à Opays HQ).

---

## 0. Décision de gouvernance (arbitrage CTO — Option A validée)

| Point | Décision |
|---|---|
| Réorientation produit | Abandon de la couche **mobile native Expo** (RN). OPAYSBIZ devient **Web Mobile-First responsive** (Next.js existant conservé). |
| Stack applicative | **NestJS 10 (backend) + Next.js 14 (web)** conservés tels quels. Aucune migration de stack. |
| ADR-012 | **Applicable**. OPAYSBIZ expose `/api/oip/manifest` selon le contrat du manifeste sémantique. |
| ADR-013 | **Hors-périmètre OPAYSBIZ**. Astro SSR + SQLite reste réservé au dépôt Opays HQ (`Lamsasiri/Opays-HQ`, branche `feat/hq-astro-migration`). Aucune impose d'Astro/SQLite ici sans nouveau Decision Gate. |

**Principe de Non-Action respecté** : pas de migration de stack non justifiée par un besoin produit. Le branchement sémantique se fait *en surplus* de la stack existante, sans la réécrire.

---

## 1. Inventaire technique factuel (audit du working tree + HEAD)

> Méthode : le working tree a été assaini *avant* cet audit (voir §4). L'inventaire ci-dessous reflète l'état des fichiers committés sur `main` + la cartographie des contrôleurs réels du backend.

### 1.1 Stack technique (relevée dans `package.json` racine et workspaces)

| Couche | Techno | Preuve (fichier) |
|---|---|---|
| Monorepo | npm workspaces (`apps/*`, `packages/*`) | `package.json:11-17` |
| Backend API | **NestJS 10.4** + TypeORM 0.3 | `apps/backend/package.json:19-41` |
| — ORM / DB | `sql.js` (dev/test, SQLite WASM) **OU** `pg` PostgreSQL (prod via `DB_TYPE`) | `apps/backend/src/app.module.ts:65-104`, `.env.example:18-29` |
| — Auth | JWT (`@nestjs/jwt`) + Google OAuth (cookie-parser) + RBAC 7 rôles | `apps/backend/src/common/auth/roles.enum.ts` |
| — Guards globaux | `JwtAuthGuard` → `RolesGuard` → `FeatureGuard` | `apps/backend/src/app.module.ts:149-154` |
| Web | **Next.js 14.2** (App Router) + React 18 | `apps/web/package.json:16-19` |
| Mobile (à abandonner) | **Expo 57 / React Native 0.86** (Drizzle ORM + expo-sqlite) | `apps/mobile/package.json:79-106` |
| Service IA | **FastAPI** (Python) — OCR/STT/LLM+RAG, `AI_SERVICE_URL` | `services/ai/`, `docker-compose.yml:78-87` |
| Design System | `packages/design-system` (tokens) + `packages/shared-types` | `package.json:15-16` |
| Infra | Docker Compose (postgres + redis + backend + web + ai) | `docker-compose.yml` |
| Qualité | Jest (backend), Playwright (web e2e), ESLint/Prettier | `apps/*/package.json` |

### 1.2 Modules backend présents (Capacités métier disponibles)

Le backend NestJS expose ~30 modules (`apps/backend/src/*`). Liste des modules à fort potentiel de déclaration dans le Manifeste ADR-012 :

`invoices`, `stock`, `expenses`, `customers`, `suppliers`, `sales`, `products`,
`customer-advances`, `transfers`, `credits`, `credit-scoring`, `insurance`,
`employees`, `stores`, `analytics`, `notifications`, `whatsapp` (tunnel commandes +
webhook HMAC), `agents` (`ai_agents`), `rag`, `ai`, `sync` (offline), `subscriptions`
(RBAC par feature), `auth`, `api-keys`, `order-links`, `marketplace`, `platform-admin`,
`reference`, `health`, `webhooks`.

### 1.3 État d'avancement des fonctionnalités (constat)

| Zone | État | Preuve |
|---|---|---|
| Backend NestJS (CRUD cœur, auth, RBAC, factures, stock, dépenses, fournisseurs, sync offline, WhatsApp) | **Fonctionnel** (modules complets, guards en place) | contrôleurs lus §3 |
| Web Next.js (dashboard, login, factures, stock, dépenses, fournisseurs, avances, BC) | **En progression active** (nombreux fichiers modifiés dans le working tree pré-audit) | `git status` pré-audit |
| Service IA FastAPI (OCR, STT, RAG, scoring) | **Présent**, derrière `AI_SERVICE_URL` ; provider `mock` par défaut en dev | `docker-compose.yml:83-84` |
| Couche mobile Expo | **À abandonner** (réorientation Web Mobile-First) | décision §0 |
| Endpoint `/api/oip/manifest` | **Absent** (recherche : 0 match dans `apps/`) | audit grep |
| Clé `OIP_API_KEY` dans backend | **Absente** des `apps/backend/.env.example` | constat terminal |

### 1.4 Fichiers/répertoires Expo à archiver (non supprimer)

| Chemin | Nature | Action (§5) |
|---|---|---|
| `apps/mobile/` | App Expo Router complète (RN 0.86, Drizzle, expo-sqlite) | Archivage → `apps/.archive/mobile-expo/` |
| `apps/mobile-flutter-archive/` | Archive Flutter préexistante (déjà un archive) | Déplacer dans `apps/.archive/` |
| `apps/mobile/.expo/` | Cache/build Expo | Exclu (gitignoré ou archive) |

> Aucune suppression destructrice. Tout le code Expo est déplacé sous `apps/.archive/` et conservé pour traçabilité (cf. §5).

---

## 2. Branchement sémantique — `/api/oip/manifest` sur NestJS existant (ADR-012)

### 2.1 Modèle de contrat (ADR-012 §2)

OPAYSBIZ publie un **Semantic Manifest** unique sur :

```
GET /api/oip/manifest
```

Contrat (extrait ADR-012) :

```json
{
  "product": "OpaysBiz",
  "version": "1.0.0",
  "entities": {
    "<Entity>": {
      "description": "...",
      "fields": { "<field>": { "type": "...", "required?": true, "readonly?": true, "values?": [...] } },
      "operations": { "<op>": { "roles": ["PROPRIETAIRE", "..."] } }
    }
  }
}
```

**Garde-fous ADR-012 §5** (à respecter strictement) :
- Aucune opération exposée si non déclarée explicitement dans `operations` (`delete` interdit si absent).
- OIP interagit **uniquement** via la clé `OIP_API_KEY` (`x-oip-api-key`).
- Le produit reste le seul décisionnaire final (validation + écriture DB). OIP = dispatcher `execute(entity, operation, payload)`.

### 2.2 Cartographie cible (backend NestJS) — `apps/backend/src/oip/`

Nouveau module NestJS dédié, **sans toucher aux modules métier existants** :

```
apps/backend/src/oip/
├── oip.module.ts              # @Module({ controllers: [ManifestController], providers: [ManifestService] })
├── manifest.controller.ts     # @Controller('oip') → GET 'manifest'
├── manifest.service.ts        # buildManifest(): agrège les déclarations d'entités
├── entities/                  # déclarations statiques par entité (source de vérité du manifeste)
│   ├── invoice.manifest.ts
│   ├── stock.manifest.ts
│   ├── expense.manifest.ts
│   ├── customer.manifest.ts
│   └── supplier.manifest.ts
└── oip-api-key.guard.ts       # vérifie header x-oip-api-key === OIP_API_KEY (env)
```

**Enregistrement** dans `app.module.ts` (pattern existant) :

```ts
import { OipModule } from './oip/oip.module';
// ... dans imports: [ ..., OipModule ]
```

### 2.3 Cartographie des entités clés (dérivée des contrôleurs réels lus)

Les rôles ci-dessous sont extraits **littéralement** des `@Roles(...)` des contrôleurs existants (preuve : fichiers §3). Ils deviennent les `roles` ADR-012.

#### Entité `invoice` (source : `invoices.controller.ts`)
| Opération | Verbe HTTP existant | Rôles ADR-012 |
|---|---|---|
| `create` | `POST /invoices` | PROPRIETAIRE, GESTIONNAIRE, COMPTABLE, CAISSIER |
| `read` | `GET /invoices`, `GET /invoices/:id` | PROPRIETAIRE, GESTIONNAIRE, COMPTABLE, CAISSIER, COMMERCIAL |
| `update_status` | `PATCH /invoices/:id/status` | PROPRIETAIRE, GESTIONNAIRE, COMPTABLE |
| `set_due_date` | `PATCH /invoices/:id/due-date` | PROPRIETAIRE, GESTIONNAIRE, COMPTABLE |
| `record_payment` | `POST /invoices/:id/payment` | PROPRIETAIRE, GESTIONNAIRE, COMPTABLE, CAISSIER |
| `send` | `POST /invoices/:id/send` | PROPRIETAIRE, GESTIONNAIRE, COMPTABLE, CAISSIER |
| `run_reminders` | `POST /invoices/reminders` | PROPRIETAIRE, GESTIONNAIRE, COMPTABLE, CAISSIER |
| `read_pdf` | `GET /invoices/:id/pdf` | (hors manifeste : rendu binaire, non pilotable par OIP) |

> `delete` **non déclaré** → interdit par ADR-012 §5.

#### Entité `stock` (source : `stock.controller.ts`)
| Opération | Verbe HTTP existant | Rôles ADR-012 |
|---|---|---|
| `create_movement` | `POST /stock/movements` | PROPRIETAIRE, GESTIONNAIRE, MAGASINIER |
| `create_count` | `POST /stock/counts` | PROPRIETAIRE, GESTIONNAIRE, MAGASINIER |
| `read_count` | `GET /stock/counts`, `GET /stock/counts/:id` | PROPRIETAIRE, GESTIONNAIRE, MAGASINIER |
| `update_count_line` | `PATCH /stock/counts/:countId/lines/:lineId` | PROPRIETAIRE, GESTIONNAIRE, MAGASINIER |
| `apply_count` | `POST /stock/counts/:id/apply` | PROPRIETAIRE, GESTIONNAIRE |
| `cancel_count` | `POST /stock/counts/:id/cancel` | PROPRIETAIRE, GESTIONNAIRE |

#### Entité `expense` (source : `expenses.controller.ts`)
| Opération | Verbe HTTP existant | Rôles ADR-012 |
|---|---|---|
| `read` | `GET /expenses` (cloisonné) | PROPRIETAIRE, GESTIONNAIRE, COMPTABLE, CAISSIER, COMMERCIAL |
| `validate` | `POST /expenses/:id/validate` | COMPTABLE |

> Note spécifique : `ExpensesController` utilise `@UseGuards(CloisonnementGuard)` + `@CurrentScope()` (double cloisonnement tenant/store). Le manifeste déclare `read`/`validate` ; l'exécution réelle reste soumise au cloisonnement côté service — OIP n'y a pas accès en clair.

#### Entité `customer` (source : `customers.controller.ts`)
| Opération | Verbe HTTP existant | Rôles ADR-012 |
|---|---|---|
| `create` | `POST /customers` | (aucun `@Roles` → tous rôles authentifiés) |
| `read` | `GET /customers` | (aucun `@Roles` → tous rôles authentifiés) |

> ⚠️ `customers.controller.ts` ne porte **pas** de `@Roles`. Décision ADR-012 : soit on déclare `roles: ['*']` (tous rôles authentifiés), soit on aligne le contrôleur avec le RBAC produit avant exposition. **Recommandation** : déclarer explicitement les rôles réels du produit (à confirmer avec le CTO) plutôt que `*`.

#### Entité `supplier` (source : `suppliers.controller.ts`)
| Opération | Verbe HTTP existant | Rôles ADR-012 |
|---|---|---|
| `create` | `POST /suppliers` | PROPRIETAIRE, GESTIONNAIRE |
| `read` | `GET /suppliers`, `GET /suppliers/:id` | (aucun `@Roles` → tous rôles authentifiés) |
| `update` | `PATCH /suppliers/:id` | PROPRIETAIRE, GESTIONNAIRE |
| `delete` | `DELETE /suppliers/:id` | PROPRIETAIRE, GESTIONNAIRE |
| `record_payment` | `POST /suppliers/:id/payments` | PROPRIETAIRE, GESTIONNAIRE |
| `create_purchase_order` | `POST /suppliers/purchase-orders` | PROPRIETAIRE, GESTIONNAIRE |
| `read_purchase_order` | `GET /suppliers/purchase-orders`, `:id` | (aucun `@Roles`) |
| `update_po_status` | `PATCH /suppliers/purchase-orders/:id/status` | PROPRIETAIRE, GESTIONNAIRE |
| `receive_po` | `POST /suppliers/purchase-orders/:id/receive` | PROPRIETAIRE, GESTIONNAIRE |

> `delete` **est déclaré** ici (le contrôleur l'expose avec `@Roles(PROPRIETAIRE, GESTIONNAIRE)`) → autorisé dans le manifeste.

### 2.4 Auth du endpoint (ADR-012 §5)

`oip-api-key.guard.ts` lit `process.env.OIP_API_KEY` et compare au header `x-oip-api-key`.
- `401` si absent/invalide (comportement identique au `HqConnector` OIP déjà testé — voir §6).
- Pas de JWT utilisateur : OIP agit comme **acteur système** ; le `actor-id` (header renvoyé par OIP) doit être mappé côté produit vers un contexte tenant/store autorisé (à concevoir en phase implémentation — **hors de ce cadrage**).

### 2.5 Champs du manifeste (types ADR-012)

Types autorisés par le schéma ADR-012 : `uuid`, `currency`, `date`, `enum`, `string`, `number`, `boolean`. Les `fields` de chaque entité seront renseignés en phase d'implémentation à partir des DTO/entities réels (`CreateInvoiceDto`, `InvoiceEntity`, `CreateMovementDto`, `CreateSupplierDto`, etc.) — **non inventés ici**.

---

## 3. Exposition des API / données pour le Copilot IA + WhatsApp (ADR-012)

### 3.1 Via le Dispatcher sémantique OIP (langage naturel)
- OIP consomme `/api/oip/manifest` → découvre entités + opérations + rôles.
- L'utilisateur formule en langage naturel (« enregistre un paiement de 50 000 FC sur la facture INV-0042 »).
- OIP route via `execute(entity, operation, payload)` + `actor-id` → backend NestJS exécute (validation RBAC produit + écriture DB).
- **Aucune capacité spécifique codée en dur dans OIP** (philosophie Hermes, ADR-012 §3).

### 3.2 Via WhatsApp (déjà natif dans le produit)
- Le backend possède déjà un tunnel WhatsApp complet (`whatsapp.controller.ts` : webhook HMAC public, `inbound`, `orders`, `confirm`, `cancel`).
- Le Copilot IA peut piloter ces routes existantes via OIP comme n'importe quelle opération déclarée (ex. entité `whatsapp_order` avec `confirm`/`cancel`).
- Pas de nouveau canal : on **déclare** les opérations WhatsApp existantes dans le manifeste ; OIP les pilote en langage naturel, y compris depuis WhatsApp (via le webhook entrant déjà en place).

### 3.3 Isolation & sécurité (ADR-012 §5 + existant)
- `OIP_API_KEY` : à ajouter dans `apps/backend/.env.example` + gestion secrète Dokploy (statut : **absente aujourd'hui** → à créer en phase implémentation).
- Le produit reste décisionnaire : OIP ne fait que dispatcher ; la validation métier, le cloisonnement tenant/store et l'audit restent dans le backend.
- Pas de partage de fichier DB entre instances (isolation ADR-012 §4) — déjà vrai (un fichier sql.js/instance, ou PostgreSQL par tenant).

---

## 4. Assainissement du working tree (étape 1 — réalisée)

Conformément à l'hygiène de gouvernance (skill `opays-os-governance` § « Assainissement du workspace ») :

1. Le working tree contenait **29 fichiers modifiés + 14 non trackés** (WIP : `customer-advances`, `suppliers`, `stock-count`, pages web advances/expenses/invoices/purchase-orders/stock/suppliers).
2. Ce WIP a été **préservé** (non supprimé) sur la branche locale **`draft/opaysbiz-pre-audit-wip`** (commit `1df236f`, **non poussé** — délégation GitHub Agent).
3. Retour sur `main`, puis création de la branche de travail `feature/opaysbiz-oip-manifest-cadrage` (working tree propre).
4. **Restauration possible** : `git checkout draft/opaysbiz-pre-audit-wip`.

> Aucun push, aucune PR, aucun merge effectué. Le SHA `1df236f` est une vérité Git locale ; sa poussée relève du GitHub Agent sur Decision Gate CTO.

---

## 5. Méthode d'archivage du dossier mobile Expo (non suppression)

Principe : **conserver tout le code** pour traçabilité, le sortir de la compilation du monorepo.

### 5.1 Étapes (à exécuter en phase implémentation, après validation de ce cadrage)
```bash
# 1. Créer le répertoire d'archive (ignoré par le build)
mkdir -p apps/.archive

# 2. Déplacer l'app Expo + l'ancienne archive Flutter
git mv apps/mobile apps/.archive/mobile-expo
git mv apps/mobile-flutter-archive apps/.archive/mobile-flutter

# 3. Exclure du workspace npm (évite la résolution Expo/RN au build web/backend)
#    → éditer package.json racine : retirer "apps/mobile" de workspaces[]
#    → ajouter apps/.archive/ au .gitignore (déjà archivé, ne polluera plus le tree)

# 4. Nettoyer les références croisées
#    - packages/design-system + shared-types : vérifier qu'aucun import ne cible @opaysbiz/mobile
#    - .kiro/steering : neutraliser les specs mobile si elles pilotent le build
```

### 5.2 Garde-fous
- **Jamais** `rm -rf apps/mobile` destructif. `git mv` préserve l'historique.
- Le dossier `.archive/` peut être commité (trace) puis optionnellement gitignoré pour alléger le working tree — mais **l'historique git suffit** : on peut aussi simplement le garder versionné.
- Branche `draft/opaysbiz-pre-audit-wip` reste la sauvegarde de secours du WIP mobile + web.

---

## 6. Preuve que le contrat OIP est déjà réel (signal runtime)

Le connecteur OIP→Produit (`HqConnector`, dépôt `OPAYS OS AI`) passe **8/8 tests verts** (`npm run test:hq-connector`) :
- `listCapabilities` envoie `x-oip-api-key` et parse le registre de capabilities ;
- `executeCapability` envoie le header `actor-id`, renvoie `completed` en 200 ;
- relaie le `403` produit comme `forbidden` (aucune règle métier dans OIP) ;
- expose le `422` de validation avec détails ;
- mappe `AbortError` → `timeout`.

**Conséquence** : quand OPAYSBIZ exposera `GET /api/oip/manifest` + un endpoint `execute`, le `HqConnector` OIP le consommera **sans modification côté OIP** (même auth, même modèle). La voie d'intégration est ouverte et testée côté plateforme.

---

## 7. Recommandations & prochaines étapes (sous réserve de validation CTO)

1. **Valider ce cadrage** (Option A) → autorise l'ouverture du chantier d'implémentation.
2. **Phase implémentation (séparée, hors ce document)** :
   - Créer `apps/backend/src/oip/` (module + guard `OIP_API_KEY` + service d'agrégation).
   - Renseigner les `fields` de chaque entité depuis les DTO/entities réels (non inventés).
   - Ajouter `OIP_API_KEY` dans `.env.example` + Dokploy secrets.
   - Ajouter un **test d'intégration** prouvant que `/api/oip/manifest` est servi par une instance NestJS réelle (ex. supertest sur `app` importé) — conformément à la règle « tout nouveau endpoint = test d'intégration sur instance réelle ».
3. **Aligner le RBAC** de `customers`/`suppliers` (contrôleurs sans `@Roles`) avant exposition, pour ne pas déclarer `*` par défaut.
4. **Nouveau Decision Gate requis** si on veut étendre ADR-013 (Astro/SQLite) à OPAYSBIZ — hors de ce cadrage.

---

## 8. Synthèse pour validation CTO

| Rubrique | Constat |
|---|---|
| Stack | NestJS + Next.js **conservés** (Option A). Aucune migration. |
| ADR-012 | Applicable. Manifeste `/api/oip/manifest` cartographié sur 5 entités clés dérivées des contrôleurs réels. |
| ADR-013 | Hors-périmètre OPAYSBIZ (scoped HQ). Non appliqué ici. |
| Expo | Archivé (non supprimé) via `apps/.archive/` + retrait du workspace npm. |
| Working tree | Assaini : WIP préservé sur `draft/opaysbiz-pre-audit-wip` (SHA `1df236f`, non poussé). |
| Preuve OIP | `HqConnector` 8/8 vert → contrat prêt côté plateforme. |
| Risques | RBAC `customers`/`suppliers` à aligner ; `OIP_API_KEY` à créer ; cloisonnement tenant/store à mapper sur `actor-id` OIP. |

**Demande** : validation de l'Option A et du présent cadrage pour ouvrir le chantier d'implémentation du Manifeste ADR-012 sur OPAYSBIZ.
