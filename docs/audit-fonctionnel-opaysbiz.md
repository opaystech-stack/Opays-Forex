# Audit fonctionnel OpaysBiz — Architecture sectorielle, Multi-Store, RBAC & modularité

> **Statut** : Proposition d'architecture pour validation CTO.  
> **Date** : 14 juillet 2026  
> **Auteur** : Agent (Architecture OIP / OpaysBiz)  
> **Dépôt** : `C:\LAPOSTE\Projets\OPAYSBIZ` — branche `feature/opaysbiz-oip-manifest-cadrage`  
> **Références** : ADR-012 (Semantic Manifest), ADR-013 (hors périmètre OpaysBiz), `docs/cadrage-opaysbiz.md`.

---

## 1. Objectif de ce document

Suite au cadrage technique OpaysBiz (`docs/cadrage-opaysbiz.md`), ce document analyse le **domaine métier existant** et propose une architecture d'**adaptabilité sectorielle** couplée au branchement sémantique ADR-012. Il couvre :

1. La structuration des **profils sectoriels** dans le Manifeste Sémantique.
2. Le **cloisonnement Multi-Boutique** et l'épuration de l'interface par rôle (RBAC).
3. La **modularité fonctionnelle** (feature flags / plugins) pour activer à la demande quatre capacités clés.
4. Une **feuille de route d'implémentation** cohérente avec le cycle de migration OIP.

---

## 2. Inventaire du domaine existant (constat factuel)

### 2.1 Stack et modules déjà en place

Le backend NestJS possède déjà l'essentiel du domaine générique :

| Couche | Fichier clé | Constats |
|---|---|---|
| Auth / RBAC | `common/auth/roles.enum.ts` | 7 rôles : `SUPER_ADMIN`, `PROPRIETAIRE`, `GESTIONNAIRE`, `CAISSIER`, `MAGASINIER`, `COMPTABLE`, `COMMERCIAL`. |
| Tenants | `auth/tenant.entity.ts` | `id`, `name`, `status` (`ACTIVE`/`SUSPENDED`). Aucun profil sectoriel. |
| Utilisateurs | `auth/user.entity.ts` | `tenantId`, `role`, `phone`. Pas de rattachement à une boutique par défaut. |
| Boutiques | `stores/store.entity.ts` | `id`, `tenantId`, `name`, `location`. Multi-store **technique** déjà présent. |
| Produits | `products/product.entity.ts` | `sku`, `name`, `category`, `barcode`, `lowStockThreshold`. Générique. |
| Ventes | `sales/sale.entity.ts` + `sale-line.entity.ts` | Lignes de vente avec `productId`, `quantity`, `unitPriceMinor`, `lineDiscountMinor`. |
| Factures | `invoices/invoice.entity.ts` | Générées depuis une vente (`saleId`), avec PDF. |
| Stock | `stock/stock-movement.entity.ts` | Mouvements `IN`/`OUT`/`ADJUSTMENT`, valorisation FIFO/CMUP. |
| Fournisseurs / BC | `suppliers/` | Fournisseurs, bons de commande, paiements, réception. |
| Dépenses | `expenses/expense.entity.ts` | Catégories fermées, validation comptable. |
| Abonnements | `subscriptions/domain/feature.ts` + `plan.ts` | 9 feature keys existantes, gating par `@RequiresFeature`. |
| WhatsApp | `whatsapp/` | Tunnel de commandes, webhook entrant HMAC. |
| Copilot IA / RAG | `rag/`, `ai/`, `agents/` | Questions sémantiques, embeddings, agents autonomes. |

### 2.2 Lacunes relevées pour l'objectif actuel

| Manque | Impact |
|---|---|
| Aucun champ `sector` sur `TenantEntity`. | Impossible d'adapter vocabulaire, entités et règles métier par métier. |
| Aucune table de synonymes sectoriels. | Le Copilot IA/OIP ne comprend pas le jargon métier local. |
| Pas de distinction activée/masquée par profil. | Toutes les entités sont visibles, même inutiles pour un restaurant ou une pharmacie. |
| Le Multi-Store n'est pas systématiquement appliqué. | Certaines routes métier semblent tenant-only (risque de fuite entre boutiques). |
| Rôles trop larges sur `customers`/`suppliers`. | `customers.controller.ts` et `suppliers.read*` n'ont pas de `@Roles` → tous les rôles authentifiés accèdent. |
| Quatre capacités clés non gatées. | Impression physique, commandes WhatsApp auto, réapprovisionnement, scanner codes-barres ne sont pas des `FeatureKey`. |

---

## 3. Profils sectoriels dans le Manifeste Sémantique (ADR-012)

### 3.1 Principe

Le **Semantic Manifest** actuel (`apps/backend/src/oip/entities/manifest.entities.ts`) décrit 5 entités génériques (`invoice`, `stock`, `expense`, `customer`, `supplier`). Il doit être complété par une section `profiles` qui modèle le **contexte métier** du tenant. Cela permet à OIP/PX de :

- traduire le langage naturel utilisateur en opérations du manifeste ;
- masquer les entités inutiles pour un secteur ;
- adapter les labels, champs et formats de données ;
- guider le Copilot dans la formulation des réponses.

### 3.2 Extension du type `SemanticManifest`

```ts
export interface SectorProfile {
  code: string;                    // ex: 'pharmacy'
  label: string;                   // ex: 'Pharmacie'
  synonyms: string[];              // mots-clés déclencheurs en NLU
  hiddenEntities?: string[];       // entités du manifeste masquées
  extraFields?: Record<string, ManifestField>; // champs sectoriels ajoutés
  formats?: Record<string, string>;// formats attendus (date, numéro de lot, etc.)
  unitOfMeasure?: string[];        // unités de mesure métier
  defaultCurrency?: string;        // CDF par défaut pour RDC
}

export interface SemanticManifest {
  product: string;
  version: string;
  defaultProfile: string;
  profiles: Record<string, SectorProfile>;
  entities: Record<string, ManifestEntity>;
}
```

### 3.3 Cartographie des 8 profils

| Profil | Code | Entités masquées | Champs ajoutés | Synonymes clés |
|---|---|---|---|---|
| **Pharmacie** | `pharmacy` | — | `lot`, `expiryDate`, `registrationNumber`, `posology`, `prescriptionRequired` | médicament, lot, DLUO, ordonnance, générique, DCI |
| **Quincaillerie** | `hardware` | `expense` (partiel) | `unitOfMeasure` (mètre, kg, pièce), `diameter`, `material` | fer, ciment, tôle, outil, plomberie, électricité |
| **Boutique** | `boutique` | — | `size`, `color`, `collection`, `brand` | article, collection, taille, couleur, marque |
| **Restaurant** | `restaurant` | `stock` (remplacé par `inventory`) | `recipe`, `ingredient`, `portion`, `tableNumber`, `kitchenTicket` | plat, recette, ingrédient, table, ticket cuisine, addition |
| **Grossiste** | `wholesaler` | — | `minimumOrderQty`, `wholesalePriceMinor`, `packaging` | carton, palette, prix gros, MOQ, conditionnement |
| **Détaillant** | `retailer` | `supplier` (lecture seule masquée) | `shelfLocation`, `retailPriceMinor` | rayon, prix détail, étiquette, inventaire |
| **Dépôt** | `depot` | `invoice`, `customer` | `warehouseZone`, `palletId`, `inboundShipmentId` | entrepôt, zone, palette, réception, expédition |
| **Alimentation** | `grocery` | — | `expiryDate`, `organic`, `unitOfMeasure` (kg, L, unité) | denrée, périssable, bio, litre, kilo |

### 3.4 Dictionnaire de synonymes (exemple Pharmacie)

```json
{
  "pharmacy": {
    "synonyms": [
      "pharmacie", "médicament", "médicaments", "lot", "DLUO", "péremption",
      "ordonnance", "générique", "DCI", "forme galénique", "posologie",
      "pharmacien", "pharmacienne", " officinal"
    ],
    "entitySynonyms": {
      "product": ["médicament", "produit pharmaceutique", "spécialité"],
      "sale": ["vente", "dispensation", "ordonnance payée"],
      "customer": ["patient", "client", "titulaire de l'ordonnance"],
      "stock": ["stock", "inventaire pharmaceutique", "lot en stock"]
    }
  }
}
```

### 3.5 Champs sectoriels dynamiques

Les champs sectoriels sont **ajoutés** aux entités existantes dans le manifeste, sans modifier les tables de base. Les valeurs sont stockées dans une table d'extension (`product_attributes`, `sale_attributes`) ou en `simple-json` si le volume est faible.

Exemple d'extension produit pour la Pharmacie :

```json
{
  "product": {
    "fields": {
      "lot": { "type": "string", "description": "Numéro de lot" },
      "expiryDate": { "type": "date", "description": "Date de péremption (DLUO)" },
      "registrationNumber": { "type": "string", "description": "Numéro d'enregistrement sanitaire" },
      "prescriptionRequired": { "type": "boolean", "description": "Nécessite une ordonnance" },
      "posology": { "type": "string", "description": "Posologie usuelle" }
    }
  }
}
```

### 3.6 Recommandation : où stocker le profil sectoriel

| Option | Avantage | Inconvénient |
|---|---|---|
| A. `TenantEntity.sector` + table `sector_profiles` | Simple, requêtable | Moins flexible |
| B. Table `tenant_settings` (clé-valeur) + `sector_profiles` | Extensible | Un peu plus de code |

**Recommandation** : option A pour le MVP, avec une table `tenant_settings` parallèle pour les overrides.

---

## 4. Cloisonnement Multi-Boutique (Multi-Store) et RBAC

### 4.1 État actuel

- L'entité `StoreEntity` existe.
- Les routes `stores.controller.ts` permettent créer/lister/consulter.
- Certaines entités portent déjà `storeId` (`sales`, `stock`, `expenses` via `CloisonnementGuard`).
- Le contexte `active-store` est déjà modélisé dans `rag/entities/active-store-selection.entity.ts` (scope pour le Copilot).

### 4.2 Modèle cible : sélection active + filtrage systématique

Chaque utilisateur authentifié dispose d'un **store actif** dans sa session. Toutes les opérations métier sont filtrées par `tenantId` ET `storeId`, sauf pour les rôles globaux (`PROPRIETAIRE`, `GESTIONNAIRE`, `SUPER_ADMIN`) qui peuvent basculer entre boutiques.

```ts
interface StoreContext {
  tenantId: string;
  storeId: string;
  role: Role;
  canSwitchStore: boolean; // true pour PROPRIETAIRE/GESTIONNAIRE
}
```

### 4.3 Matrice RBAC simplifiée par rôle

| Rôle | Boutique | Vente | Facture | Stock | Client | Fournisseur | Dépense | Rapport |
|---|---|---|---|---|---|---|---|---|
| **PROPRIETAIRE** | CRUD toutes | CRUD | CRUD | CRUD | CRUD | CRUD | lecture | complet |
| **GESTIONNAIRE** | CRUD (sous tenant) | CRUD | CRUD | CRUD | CRUD | CRUD | lecture/validation partielle | avancé |
| **CAISSIER** | lecture active | CRUD | créer/lecture/paiement | — | CRUD | — | — | simple |
| **MAGASINIER** | lecture active | — | — | CRUD mouvements/comptages | lecture | lecture | — | stock |
| **COMPTABLE** | lecture | lecture | validation/relance | lecture | lecture | paiement/BC | validation | financier |
| **COMMERCIAL** | lecture | CRUD | lecture | lecture | CRUD | lecture | — | commercial |
| **SUPER_ADMIN** | plateforme | — | — | — | — | — | — | support |

### 4.4 Gardiens recommandés

La chaîne existante `JwtAuthGuard → RolesGuard → FeatureGuard` reste. On ajoute un **`StoreScopeGuard`** optionnel après `FeatureGuard` pour les routes multi-store :

```ts
@Controller('sales')
export class SalesController {
  @Post()
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.CAISSIER, Role.COMMERCIAL)
  @RequiresStoreScope() // injecte storeId actif, vérifie que l'utilisateur y a accès
  create(@TenantId() tenantId, @StoreId() storeId, @Body() dto) { ... }
}
```

### 4.5 Interface épurée par rôle

Le Manifeste Sémantique permet à PX/OIP de ne présenter que les entités/opérations autorisées pour le `actorRole` transmis. Cela garantit :

- un **caissier** ne voit que vente, facture (créer/payer), client ;
- un **magasinier** ne voit que stock et inventaire ;
- un **livreur** (rôle à créer) voit uniquement les bons de livraison liés à ses tournées.

**Rôle additionnel recommandé** : `LIVREUR` pour les secteurs restaurant/épicerie avec livraison.

---

## 5. Modularité fonctionnelle (Feature Flags / Plugins)

### 5.1 Mécanisme existant

`subscriptions/domain/feature.ts` définit déjà 9 `FeatureKey` gatés par `@RequiresFeature`. Le mécanisme est opérationnel et testé. Il suffit d'**ajouter 4 nouvelles clés**.

### 5.2 Nouvelles fonctionnalités à gater

```ts
export const FEATURE_KEYS = [
  // existants...
  'multi_store',
  'ai_assistant',
  'rag_vectoriel',
  'ai_agents',
  'whatsapp',
  'public_api',
  'webhooks',
  'financial_services',
  'advanced_reports',
  // nouveaux
  'physical_printing',
  'whatsapp_orders_auto',
  'stock_replenishment',
  'barcode_scanner',
] as const;
```

| Feature | Description | Impact UI/backend |
|---|---|---|
| `physical_printing` | Impression tickets/factures sur imprimante thermique/USB/Bluetooth. | Bouton "Imprimer" actif ; endpoint `POST /invoices/:id/print` disponible. |
| `whatsapp_orders_auto` | Conversion automatique des messages WhatsApp en commandes de vente. | Route `whatsapp/inbound` active ; agent de parsing configurable. |
| `stock_replenishment` | Suggestions de réapprovisionnement (seuils, fournisseurs, BC auto). | Module `replenishment/` ; alertes ; bons de commande pré-remplis. |
| `barcode_scanner` | Lecture codes-barres/EAN via caméra ou scanner USB. | Champ scan dans ventes/stock/produits ; API `GET /products?barcode=`. |

### 5.3 Activation par plan

| Plan | Physical Print | WhatsApp Auto | Replenishment | Barcode |
|---|---|---|---|---|
| FREE | — | — | — | — |
| PRO | ✅ | ✅ | ✅ | ✅ |
| ENTERPRISE | ✅ | ✅ | ✅ | ✅ |

> Le gating reste géré par `@RequiresFeature` sur les contrôleurs concernés. Aucune modification de la stack.

### 5.4 Architecture plugin (option post-MVP)

Pour aller plus loin, chaque feature peut devenir un **module NestJS optionnel** chargé dynamiquement :

```
apps/backend/src/plugins/
├── physical-printing/
├── whatsapp-auto/
├── replenishment/
└── barcode/
```

Chaque plugin expose :
- un `PluginManifest` (entités/operations additionnelles) ;
- un registre auprès du `ManifestService` pour enrichir `/api/oip/manifest` à chaud.

**Pour le MVP**, on reste sur des `@RequiresFeature` simples. La modularité plugin est un **Decision Gate ultérieur**.

---

## 6. Intégration avec le Manifeste Sémantique ADR-012

### 6.1 Ce qui change dans le manifeste

Le `ManifestService` doit :

1. Lire `tenant.sector`.
2. Charger le profil sectoriel correspondant.
3. Fusionner les champs génériques + champs sectoriels.
4. Masquer les entités listées dans `hiddenEntities`.
5. Filtrer les opérations selon `actorRole` si fourni.
6. Émettre la section `features` activées pour le tenant (pour que PX sache quoi afficher).

### 6.2 Exemple de payload manifeste cible (restaurant)

```json
{
  "product": "OpaysBiz",
  "version": "1.0.0",
  "defaultProfile": "boutique",
  "activeProfile": "restaurant",
  "profiles": { "restaurant": { "label": "Restaurant", "synonyms": [...] } },
  "features": ["physical_printing", "whatsapp_orders_auto", "barcode_scanner"],
  "entities": {
    "sale": {
      "description": "Vente / addition restaurant.",
      "fields": {
        "tableNumber": { "type": "string", "description": "Numéro de table" },
        "kitchenTicket": { "type": "boolean", "description": "Ticket envoyé en cuisine" },
        "recipe": { "type": "string", "description": "Recette du plat" }
      },
      "operations": { "create": { "roles": ["CAISSIER", "COMMERCIAL", "GESTIONNAIRE", "PROPRIETAIRE"] } }
    },
    "stock": { "hidden": true }
  }
}
```

### 6.3 Sécurité OIP

- Le dispatch via `POST /api/oip/execute` vérifie que `(entity, operation)` est bien dans le manifeste **actif du tenant**.
- `actorRole` est comparé aux `roles` de l'opération.
- `actorId` = `tenantId` (acteur système OIP), avec vérification `tenant.status === 'ACTIVE'`.
- Le `storeId` actif est passé dans le `payload` ou résolu côté produit.

---

## 7. Feuille de route d'implémentation

### Phase 1 — Fondations (branche actuelle)

| # | Tâche | Livrable | Tests |
|---|---|---|---|
| 1.1 | Finaliser `POST /api/oip/execute` avec routage réel. | `execute.service.ts`, `oip.controller.ts` | `test/oip-execute.e2e-spec.ts` |
| 1.2 | Archiver Expo via `git mv` + retrait workspace. | `apps/.archive/mobile-expo/` | build web/backend OK |
| 1.3 | Ajouter `OIP_API_KEY` dans `.env.example` + Dokploy secrets. | config | — |

### Phase 2 — Profils sectoriels

| # | Tâche | Livrable | Tests |
|---|---|---|---|
| 2.1 | Ajouter `sector` à `TenantEntity` + CRUD admin. | migration/entity/controller | e2e admin |
| 2.2 | Créer `sector-profiles/` (8 profils) avec synonymes/champs/formats. | `sector-profile.service.ts` | unit tests |
| 2.3 | Étendre `ManifestService` pour fusionner profil actif. | `manifest.service.ts` | e2e manifeste par profil |
| 2.4 | Ajouter table `product_attributes` (clé-valeur) pour les champs sectoriels. | entity/service | tests CRUD |

### Phase 3 — Multi-Store & RBAC

| # | Tâche | Livrable | Tests |
|---|---|---|---|
| 3.1 | Ajouter `storeId` aux routes métier qui en manquent. | patchs controllers | e2e cloisonnement |
| 3.2 | Créer `@StoreId()` + `StoreScopeGuard`. | décorateur/garde | tests unitaires |
| 3.3 | Table `user_store_access` pour les rôles non-globaux. | entity/service | tests |
| 3.4 | Aligner `@Roles` sur `customers`/`suppliers`. | controllers | e2e sécurité |
| 3.5 | Ajouter rôle `LIVREUR`. | `roles.enum.ts` + UI | — |

### Phase 4 — Feature flags & capacités clés

| # | Tâche | Livrable | Tests |
|---|---|---|---|
| 4.1 | Ajouter 4 `FeatureKey` dans `feature.ts` + `plan.ts`. | domain | tests plan |
| 4.2 | Gate impression physique sur `invoices.controller.ts`. | `@RequiresFeature('physical_printing')` | e2e |
| 4.3 | Module `replenishment/` : seuils, alertes, BC auto. | module complet | e2e |
| 4.4 | Scanner code-barres : endpoint `GET /products?barcode=` + UI. | controller + web | e2e |
| 4.5 | WhatsApp auto : parser + conversion `whatsapp_order` → `sale`. | service | e2e |

### Phase 5 — Intégration OIP/PX

|| # | Tâche | Livrable | Tests |
||---|---|---|---|
|| 5.1 | Le manifeste expose `activeProfile`, `features`, `entities` filtrées. | `manifest.service.ts` | e2e 8 profils |
|| 5.2 | PX consomme le manifeste pour adapter le menu. | web | tests UI |
|| 5.3 | HqConnector OIP teste `execute` avec `actorRole` restaurant. | dépôt OIP | 8/8 → 12/12 |

---

## 8. UX/UI & Onboarding Specification

> Cette section formalise la **charte UX validée par le CTO** : mobile-first inspiré de **Khatabook / Udhar Book** (livre de comptes binaire, gros boutons tactiles, hiérarchie visuelle forte), avec une version PC de type **logiciel de bureau**. L'interface s'adapte dynamiquement au rôle et est configurée par un **questionnaire d'onboarding QCM**.

### 8.1 Principes directeurs

| Principe | Application |
|---|---|
| **Mobile-first** | Toutes les fonctionnalités critiques sont accessibles à une main, en 2 taps maximum. |
| **Épuration par rôle** | Chaque rôle ne voit que les tuiles et les actions autorisées par la matrice RBAC. |
| **Boutons tactiles** | Cibles ≥ 56 dp, labels courts, icônes + texte, bordures arrondies, contrastes élevés. |
| **Feedback immédiat** | Vibrations courtes, snackbars, confirmations en plein écran pour les actions irréversibles. |
| **Adaptation sectorielle** | Le vocabulaire, les couleurs et les tuiles changent selon `TenantEntity.sector`. |
| **Progressive disclosure** | Sur PC, l'interface passe en double panneau ; sur mobile, on dépile par écrans. |

---

### 8.2 Flux d'Onboarding (Questionnaire QCM)

L'onboarding remplace l'inscription classique par un **formulaire en 4 étapes** qui configure à la fois `TenantEntity` et `UserEntity`. Chaque étape est un écran pleine hauteur avec un seul focus.

#### Étape 1 — Numéro de téléphone

- **Écran** : champ numérique formaté, indicateur pays (RDC par défaut), bouton "Recevoir le code".
- **Validation** : numéro unique, pas de doublon `UserEntity.phone`.
- **Backend** : génère un OTP à 6 chiffres (TTL 5 min), SMS via fournisseur local ou simulation en `NODE_ENV=test`.
- **Cas d'usage** : un commerçant sans adresse email crée son compte en 30 secondes.

#### Étape 2 — Vérification OTP SMS

- **Écran** : 6 cases de saisie, bouton renvoyer le code après 60 s.
- **Backend** : `POST /auth/verify-otp` valide le code et crée un **jeton temporaire d'onboarding** (TTL 15 min, rafraîchi à chaque étape).
- **Erreurs** : code invalide, code expiré, trop de tentatives (rate-limit).

#### Étape 3 — Choix du secteur (QCM)

- **Écran** : grille de 8 cartes visuelles (icône + nom), une sélection possible.
- **Options** : Boutique, Restaurant, Pharmacie, Quincaillerie, Grossiste, Détaillant, Dépôt, Alimentation.
- **Backend** : stocke `TenantEntity.sector` et initialise le profil sectoriel par défaut dans `tenant_profiles` (Option A).
- **Impact UX** : détermine le vocabulaire (client vs patient vs table), les entités masquées et les feature flags suggérés.

#### Étape 4 — Choix du rôle principal

- **Écran** : liste des rôles avec une description métier en une phrase.
- **Options** : Propriétaire, Gérant, Caissier, Magasinier, Livreur, Commercial, Comptable.
- **Backend** : stocke `UserEntity.role`. Le premier utilisateur d'un tenant est toujours **PROPRIETAIRE** (même s'il choisit un autre rôle, il peut inviter ensuite des collaborateurs avec le rôle choisi).
- **Impact UX** : définit l'écran d'accueil par défaut et les tuiles affichées.

#### Configuration DB à la fin de l'onboarding

| Table | Champs écrits | Valeur issue de |
|---|---|---|
| `TenantEntity` | `id`, `name`, `status='ACTIVE'`, `sector` | Étape 3 + nom de la boutique |
| `UserEntity` | `id`, `tenantId`, `name`, `phone`, `passwordHash`, `role` | Étape 1, 4 et mot de passe |
| `StoreEntity` | `id`, `tenantId`, `name='Principal'` | Création automatique (boutique principale) |
| `tenant_profiles` (Option A) | `sector`, `dictionary`, `hiddenEntities`, `featureSuggestions` | Étape 3 |
| `subscription` | `plan='FREE'`, `features=[]` | Valeur par défaut |

---

### 8.3 Interface Mobile-First — Profil Vendeur

Le **Vendeur** (rôle `CAISSIER` ou `COMMERCIAL`) a besoin de vendre rapidement, de consulter son chiffre et de relancer les clients. L'écran d'accueil est conçu comme un **tableau de bord binaire** : en haut l'état, au centre 4 gros boutons d'action, en bas le micro.

#### Layout de l'écran d'accueil

```
┌─────────────────────────────┐
│  Salut Jean — Lundi 14 juil │  ← Header compact, solde/CA du jour
├─────────────────────────────┤
│                             │
│  ┌─────────┐ ┌─────────┐  │
│  │  🛒     │ │  🧾     │  │  ← Boutons 48×48 mm
│  │ Nouvelle│ │ Factures│  │
│  │  vente  │ │         │  │
│  └─────────┘ └─────────┘  │
│                             │
│  ┌─────────┐ ┌─────────┐  │
│  │  👤     │ │  📊     │  │
│  │ Clients │ │  Rapport│  │
│  │         │ │  jour   │  │
│  └─────────┘ └─────────┘  │
│                             │
│       ┌───────────┐         │
│       │   🎤      │         │  ← Grand bouton micro flottant
│       │ Commande  │         │    (diamètre 72 dp, couleur accent)
│       │  vocale   │         │
│       └───────────┘         │
│                             │
│  [Stock faible] [À relancer]│  ← 2 tuiles d'alerte contextuelles
└─────────────────────────────┘
```

#### Détail des 4 boutons tactiles

| Bouton | Action | Destination | Rôle requis |
|---|---|---|---|
| **🛒 Nouvelle vente** | Ouvre le panier vierge | `/sales/new` | CASHIER, COMMERCIAL, PROPRIETAIRE, GESTIONNAIRE |
| **🧾 Factures** | Liste des factures du jour | `/invoices` | tous les rôles sauf LIVREUR |
| **👤 Clients** | Carnet de clients + dettes | `/customers` | tous les rôles sauf LIVREUR |
| **📊 Rapport jour** | CA, ventes, dettes dues | `/reports/daily` | PROPRIETAIRE, GESTIONNAIRE, COMPTABLE, CASHIER (lecture seule) |

#### Bouton micro (commande vocale)

- **Position** : flottant, centré en bas, 72 dp.
- **Pression longue** : active l'écoute, affiche une vague animée, transcrit en temps réel.
- **Relâchement** : envoie le texte au service `ai/voice-to-sale` qui retourne un brouillon de vente.
- **Feedback** : vibration + snackbar "Commande vocale convertie — Vérifier avant de valider".
- **Cas d'usage** : vendeur avec les mains occupées, marché ouverte, faible alphabétisation numérique.

#### Adaptation sectorielle pour le Vendeur

| Secteur | Vocabulaire | Tuile supplémentaire | Entité masquée |
|---|---|---|---|
| Boutique | Client, Produit | Scanner code-barres | — |
| Restaurant | Table, Plat, Addition | Tables ouvertes | Fournisseur (masqué si quick-service) |
| Pharmacie | Patient, Médicament | Ordonnance (feature flag) | — |

---

### 8.4 Interface Mobile-First — Profil Livreur

Le **Livreur** a un écran ultra-simplifié : une liste de tournée, une carte (optionnelle), deux boutons d'action par livraison.

#### Layout de l'écran principal

```
┌─────────────────────────────┐
│  🚚 Tournée du 14 juil      │
│  8 livraisons · 3 en retard   │
├─────────────────────────────┤
│  ┌───────────────────────┐   │
│  │ #101 — Boutique A     │   │
│  │ 2 articles · 12 500 FC│   │
│  │ [📍 Itinéraire] [✅ Livré]│
│  └───────────────────────┘   │
│  ┌───────────────────────┐   │
│  │ #102 — Restaurant B   │   │
│  │ 5 articles · 34 000 FC│   │
│  │ [📍 Itinéraire] [⚠️ Report]│
│  └───────────────────────┘   │
│            ...              │
│                             │
│  [📷 Scanner le bon de    │   │  ← Bouton principal en bas
│      livraison]             │   │
└─────────────────────────────┘
```

#### Règles UX pour le Livreur

| Élément | Comportement |
|---|---|
| Liste triée | Par ordre géographique ou heure de passage prévue. |
| Carte | Bouton "Itinéraire" lance Google Maps / Waze avec l'adresse du client. |
| Validation | Swipe droit "Livré" + saisie du nom du réceptionnaire ; swipe gauche "Reporté" + motif. |
| Photo | Preuve de livraison obligatoire avant fermeture de la livraison. |
| Signature | Dessin sur écran si le client est présent, sinon photo du bon. |
| Offline | Mode dégradé : les livraisons sont mises en file d'attente et synchronisées dès retour réseau. |

#### Boutons de validation

- **✅ Livré** : ouvre un écran de confirmation (photo + nom du réceptionnaire + signature).
- **⚠️ Reporté** : motif rapide (client absent, adresse erronée, rupture) + nouvelle date.
- **❌ Retour** : retour entrepôt, génère automatiquement un mouvement de stock `IN`.

---

### 8.5 Version PC — Style logiciel de bureau

Sur écran large (> 1024 px), l'interface pivote vers un **double panneau** : une **sidebar** verticale fixe à gauche et une **zone de travail** à droite. Le but est de donner au gérant/comptable une vue d'ensemble sans navigation chronophage.

#### Layout PC général

```
┌──────────────────────────────────────────────────────────────────────┐
│  🔍 Recherche globale    [🛎️ Alertes] [👤 Jean — PROPRIETAIRE] [⚙️]   │  ← Top bar
├──────────┬───────────────────────────────────────────────────────────┤
│          │                                                           │
│  🏠 Accueil│   PANNEAU DE TRAVAIL (routeur Next.js)                   │
│  🛒 Ventes│                                                           │
│  📦 Stock │   • Dashboard : KPI, graphique CA, stock faible           │
│  🧾 Fact. │   • Liste / Formulaire / Rapport selon la route             │
│  👥 Clients│                                                           │
│  🏪 Boutiques│                                                          │
│  📊 Rapports│                                                         │
│  ⚙️ Config.│                                                           │
│          │                                                           │
│  [Aide]  │                                                           │
│  [Déconnexion]                                                       │
└──────────┴───────────────────────────────────────────────────────────┘
```

#### Sidebar latérale de contrôle

| Item | Rôle minimal | Description |
|---|---|---|
| 🏠 Accueil | tous | Dashboard avec KPI du jour. |
| 🛒 Ventes | CASHIER+ | Tableau des ventes, panier, historique. |
| 📦 Stock | MAGASINIER+ | Mouvements, réappro, inventaire. |
| 🧾 Factures | CASHIER+ | Liste, génération PDF, envoi. |
| 👥 Clients | CASHIER+ | Carnet, dettes, fiches. |
| 🏪 Boutiques | PROPRIETAIRE+ | Configuration multi-boutique. |
| 📊 Rapports | PROPRIETAIRE+ | CA, marges, top produits, balance. |
| ⚙️ Configuration | PROPRIETAIRE+ | Profil sectoriel, rôles, feature flags. |

#### Dashboard de gestion de stock (PC)

- **Panneau gauche** : liste des produits avec indicateur de stock (vert/orange/rouge).
- **Panneau droit** : détail du produit sélectionné avec graphique d'évolution des quantités.
- **Actions rapides** : boutons "Faire un IN", "Faire un OUT", "Commander chez le fournisseur".
- **Alertes** : produits sous le seuil `lowStockThreshold`, avec bouton "Générer un bon de commande".

#### Rapports de chiffre d'affaires (PC)

- **Filtres** : période, boutique, caissier, produit.
- **Visualisations** : courbe CA, répartition par moyen de paiement, top 10 produits.
- **Export** : CSV, PDF, impression.
- **Permissions** : un caissier ne voit que son propre chiffre ; le propriétaire voit tout.

#### Configuration multi-boutique (PC)

- **Vue arborescente** : tenant → boutiques → utilisateurs → rôles par boutique.
- **Actions** : créer une boutique, affecter un utilisateur, définir le rôle par boutique, activer/désactiver une boutique.
- **Règle** : un utilisateur peut avoir un rôle global + des rôles différents par boutique ; le rôle le plus permissif s'applique si aucune restriction n'est définie (fallback).

---

### 8.6 Synchronisation Mobile ↔ PC

| Élément | Mobile | PC | Synchronisation |
|---|---|---|---|
| Navigation | Stack d'écrans | Routes dans panneau de travail | Même API, mêmes droits. |
| Actions rapides | 4 gros boutons + micro | Boutons dans toolbar | Identique, layout adaptatif. |
| Fiches clients | Carte compacte | Fiche complète double panneau | Même données. |
| Rapports | Vue jour condensée | Tableaux + graphiques | Filtres partagés via URL. |
| Multi-boutique | Sélecteur en haut | Arborescence sidebar | `storeId` dans le contexte. |

---

### 8.7 Cas d'usage (UX scenarios)

#### Cas 1 — Boutiquier en RDC crée son compte
> Jean ouvre l'app, tape son numéro Airtel, reçoit l'OTP, choisit **Boutique**, rôle **Propriétaire**. Son écran d'accueil affiche immédiatement "Nouvelle vente", "Factures", "Clients", "Rapport jour". Le vocabulaire est "Client/Produit". Il peut scanner un code-barès dès le feature flag activé.

#### Cas 2 — Caissier dans un restaurant
> Marie se connecte avec le rôle **Caissier**. Son écran montre "Nouvelle vente" renommé "Nouvelle table", "Factures" devient "Additions", et une tuile "Tables ouvertes" apparaît. Elle n'a pas accès aux fournisseurs ni à la configuration.

#### Cas 3 — Livreur sur scooter avec connexion instable
> Paul voit sa tournée du jour. Il swipe "Livré" pour la première commande, prend une photo du réceptionnaire. Le réseau coupe. L'app stocke localement la preuve et synchronise dès le retour 3G. Le back crée automatiquement le mouvement de stock sortant à la validation.

#### Cas 4 — Gérant multi-boutique au bureau
> Sur PC, Pierre bascule entre sa boutique principale et son dépôt via la sidebar. Le dashboard compare le CA des deux points de vente. Il active le feature flag "stock_replenishment" pour le dépôt uniquement.

---

## 9. Risques et recommandations

| Risque | Mitigation |
|---|---|
| Le bruit TS1240 du repo masque les vraies erreurs de compilation. | Toujours valider avec `tsc --noEmit` et filtrer sur les fichiers modifiés. |
| RBAC `customers`/`suppliers` trop permissif. | Forcer `@Roles` sur chaque route avant exposition OIP. |
| Multi-store partiel → fuite de données. | Audit systématique des requêtes TypeORM sans `storeId`. |
| Surcharge du manifeste avec 8 profils. | Commencer par 3 profils pilotes (Boutique, Restaurant, Pharmacie). |
| Feature flags non testés. | Chaque `@RequiresFeature` doit avoir un test e2e plan FREE vs ENTERPRISE. |

---

## 10. Synthèse pour validation CTO

| Rubrique | Proposition |
|---|---|
| **Stack** | NestJS + Next.js conservés. Aucune migration. |
| **Profils sectoriels** | Extension du Semantic Manifest ADR-012 via `profiles` + `sector` sur tenant. 8 profils cartographiés, 3 pilotes recommandés. |
| **Multi-Store** | `StoreEntity` + `@StoreId()` + `StoreScopeGuard` + table `user_store_access`. |
| **RBAC** | 7 rôles existants + `LIVREUR`. Matrice par rôle. Interface épurée via filtrage manifeste. |
| **Feature flags** | 4 nouvelles clés (`physical_printing`, `whatsapp_orders_auto`, `stock_replenishment`, `barcode_scanner`) intégrées au plan existant. |
| **Architecture plugin** | Option post-MVP ; MVP reste sur `@RequiresFeature`. |
| **Feuille de route** | 5 phases, tests e2e à chaque étape, cohérent avec le cycle OIP. |
| **UX / Onboarding** | Mobile-first Khatabook/Udhar Book ; 4 étapes (téléphone, OTP, secteur, rôle) ; double panneau PC ; adaptation par rôle. |

**Décision demandée** : validation de cette architecture sectorielle + UX et autorisation d'ouvrir les Phases 2 et 3 en priorité (profils + multi-store), après finalisation de la Phase 1 (endpoint `execute` + archivage Expo).
