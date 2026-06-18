# Phase 1 — Socle backend & domaine métier cœur

## Objectif
Disposer d'une **API NestJS exécutable et testée** qui gère le catalogue produit, les
mouvements de stock et l'enregistrement d'une vente avec **total exact** et **valorisation de
stock correcte (FIFO / CMUP)**.

### Critères de succès (Definition of Done)
- `npm run build` passe sans erreur.
- Suite de tests **verte**, couverture **≥ 85 %** sur la logique métier critique
  (calcul de vente, valorisation stock, mouvements de stock).
- Endpoints opérationnels (tests e2e) :
  - CRUD produits
  - Création/listing de clients
  - Enregistrement d'une vente (décrément de stock + total calculé)
  - Consultation du stock et de sa valorisation
- API exécutable localement **sans Docker** (persistance SQLite), PostgreSQL swappable.

## Périmètre
INCLUS : modules `products`, `stock`, `customers`, `sales`, `health`, persistance SQLite via
TypeORM, logique métier pure isolée et testée, validation des entrées, gestion d'erreurs.

EXCLUS (phases ultérieures) : authentification/JWT, multi-tenant, factures PDF, sync offline,
UI mobile/web, IA, WhatsApp. (Le code est néanmoins structuré pour les accueillir.)

## Modèle de domaine (Phase 1)

### Money (Value Object)
Montants monétaires manipulés en **entiers (plus petite unité, ex. cents)** pour éviter les
erreurs de flottants. Champs : `amountMinor` (entier), `currency` (`USD` | `CDF`).

### Product
`id`, `sku` (auto-généré si absent), `name`, `description?`, `category?`,
`sellingPriceMinor`, `currency`, `barcode?`, `lowStockThreshold` (défaut 0), timestamps.
Règles : prix de vente ≥ 0 ; SKU unique.

### Customer
`id`, `name`, `phone?`, `note?`, timestamps.

### StockMovement
Trace immuable de chaque mouvement. `id`, `productId`, `type`
(`IN` | `OUT` | `ADJUSTMENT`), `quantity` (>0), `unitCostMinor` (pour les `IN`, sert à la
valorisation), `reason`, `createdAt`.
- `IN` : réception/achat (avec coût unitaire) — alimente les lots FIFO.
- `OUT` : vente/sortie — consomme le stock.
- `ADJUSTMENT` : correction (peut être + ou − selon `quantity` signée).

### Stock & valorisation
Le stock d'un produit = somme algébrique des mouvements. Deux méthodes de valorisation du
**coût des marchandises** et de la **valeur du stock restant** :
- **FIFO** : les sorties consomment les plus anciens lots d'entrée d'abord.
- **CMUP** (coût moyen unitaire pondéré) : recalculé à chaque entrée.
La méthode est un paramètre du calcul (défaut : CMUP).

### Sale
`id`, `customerId?`, `lines[]`, `discountMinor` (remise globale, défaut 0), `currency`,
`createdAt`. Chaque **SaleLine** : `productId`, `quantity` (>0), `unitPriceMinor`,
`lineDiscountMinor` (défaut 0).
- Total ligne = `quantity × unitPriceMinor − lineDiscountMinor` (≥ 0).
- Total vente = Σ totaux lignes − `discountMinor` (≥ 0).
- À l'enregistrement : un `StockMovement` `OUT` est créé par ligne ; le stock ne peut pas
  devenir négatif (vente refusée si stock insuffisant, erreur explicite).
- Toutes les lignes et la vente partagent une même devise (cohérence vérifiée).

## Règles métier critiques (à tester exhaustivement)
1. Calcul des totaux : remises par ligne et globale, arrondis, total jamais négatif.
2. Cohérence de devise (rejet si mélange).
3. Valorisation FIFO et CMUP (y compris ventes multi-lots).
4. Refus de vente si stock insuffisant.
5. Mouvements de stock : quantités strictement positives (sauf ADJUSTMENT signé).

## API (REST)
```
GET    /health
POST   /products              créer un produit
GET    /products              lister
GET    /products/:id          détail
PATCH  /products/:id          modifier
DELETE /products/:id          supprimer
GET    /products/:id/stock    quantité + valorisation (?method=fifo|cmup)
POST   /stock/movements       enregistrer un mouvement (IN/OUT/ADJUSTMENT)
GET    /customers             lister
POST   /customers             créer
POST   /sales                 enregistrer une vente (décrémente le stock)
GET    /sales                 lister
GET    /sales/:id             détail
```

## Stack & exécution
- NestJS 10 + TypeScript, TypeORM + SQLite (better-sqlite3), validation `class-validator`.
- Tests : Jest (unitaires sur le domaine) + Supertest (e2e sur les endpoints).
- Démarrage : `npm install` puis `npm run start:dev` (port `BACKEND_PORT`, défaut 3000).
- Base SQLite locale `opaysbiz.dev.sqlite` (ignorée par git).

## Notes d'architecture
- La logique métier (Money, calcul de vente, valorisation) est **pure** (sans dépendance
  framework/DB) → testable et réutilisable (y compris plus tard côté mobile en miroir).
- Les entités de persistance sont distinctes des value objects du domaine.
- Structure prête pour Phase 2 (auth/tenant) : `tenantId` prévu mais non encore imposé.
