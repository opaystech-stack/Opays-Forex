# Phase 4 — Multi-boutiques, employés & crédits clients

## Objectif
Permettre au propriétaire de piloter plusieurs boutiques : stock **par magasin**, **transferts
inter-magasins** avec workflow de validation et **intégrité transactionnelle** (pas de perte de
marchandise), gestion des **employés** (avec affectation magasin), et suivi des **crédits
clients** avec échéancier et paiements.

### Critères de succès (Definition of Done)
- `npm run build` passe ; tests verts. En particulier :
  - **Transfert** : un transfert expédié puis réceptionné **déduit la quantité du magasin
    source et l'ajoute au magasin destination** ; le total tenant est inchangé (invariant testé).
    Un transfert annulé après expédition **restitue** le stock à la source.
  - **Crédits** : le solde et le statut (`OPEN`/`PARTIAL`/`PAID`) sont corrects après paiements ;
    le sur-paiement est refusé ; la liste des crédits en retard (`overdue`) est exacte.
  - **Cloisonnement** : stores, employés, transferts et crédits restent isolés par tenant.

## 1. Multi-boutiques (Stores)
- **Store** : `id`, `tenantId`, `name`, `location?`, timestamps.
- Endpoints (protégés) : `POST/GET /stores`, `GET /stores/:id`, `PATCH /stores/:id`.
- **Stock par magasin** : `stock_movements` gagne une colonne `storeId` (nullable = non
  affecté). Les requêtes de stock acceptent un `storeId` optionnel ; sans `storeId`, la quantité
  est **consolidée** (agrégée tous magasins confondus pour le produit).
- **Vue consolidée** : `GET /stores/:id/stock/:productId` (par magasin) et
  `GET /products/:id/stock?storeId=` (filtré) ; le tableau de bord agrège par magasin.

## 2. Transferts inter-magasins
- **Transfer** : `id`, `tenantId`, `productId`, `fromStoreId`, `toStoreId`, `quantity` (>0),
  `unitCostMinor?` (figé à l'expédition), `status`, horodatages.
- **Statuts** : `PENDING` → `IN_TRANSIT` → `RECEIVED` ; ou `CANCELLED`.
- **Workflow** (transactionnel) :
  - `POST /transfers` : crée un transfert `PENDING` (source ≠ destination, quantité > 0).
  - `POST /transfers/:id/ship` : `PENDING` → `IN_TRANSIT`. Vérifie le stock disponible au
    magasin source ; crée un mouvement `OUT` (storeId = source) ; fige le coût unitaire moyen
    de la source.
  - `POST /transfers/:id/receive` : `IN_TRANSIT` → `RECEIVED`. Crée un mouvement `IN`
    (storeId = destination) au coût figé.
  - `POST /transfers/:id/cancel` : `PENDING` → `CANCELLED` (sans effet stock) ou
    `IN_TRANSIT` → `CANCELLED` (restitue un `IN` à la source).
- **Invariant** : à tout instant, la marchandise est soit à la source, soit en transit, soit à la
  destination — jamais perdue. Garantie par des opérations atomiques (transaction).

## 3. Employés
- **Employee** : `id`, `tenantId`, `name`, `position`, `phone?`, `storeId?` (affectation),
  `salaryMinor?`, `commissionRateBps?` (taux en points de base, ex. 250 = 2,5 %), `active`.
- Endpoints : `POST/GET /employees`, `GET /employees/:id`, `PATCH /employees/:id`.
- (Pointage et paie complets : différés en phase RH ultérieure ; ici fiche + affectation.)

## 4. Crédits clients
- **Credit** : `id`, `tenantId`, `customerId`, `saleId?`, `currency`, `principalMinor`,
  `paidMinor` (déf. 0), `dueDate` (ISO date), `status` (`OPEN`/`PARTIAL`/`PAID`), timestamps.
- **CreditPayment** : `id`, `tenantId`, `creditId`, `amountMinor`, `method?`, `paidAt`.
- Règles :
  - `balance = principalMinor − paidMinor` ; `paidMinor` ne peut jamais dépasser `principalMinor`
    (sur-paiement refusé).
  - Statut : `paid == 0` → `OPEN` ; `0 < paid < principal` → `PARTIAL` ; `paid == principal` → `PAID`.
  - En retard (`overdue`) : statut ≠ `PAID` **et** `dueDate < aujourd'hui`.
- Endpoints : `POST /credits`, `GET /credits` (filtre `?customerId=`, `?overdue=true`),
  `GET /credits/:id`, `POST /credits/:id/payments`.

## 5. Impacts
- `stock_movements` : ajout de `storeId` (nullable). `StockService` devient *store-aware*
  (quantité/valorisation filtrables par magasin, consolidées sinon).
- `sales` : ajout optionnel de `storeId` (le mouvement `OUT` de vente porte ce magasin).
- Logique pure testée : calcul du **solde/statut de crédit** (`credit-math.ts`).

## 6. Hors périmètre (différé)
Pointage géolocalisé, calcul de paie complet, commissions automatiques sur ventes,
politiques de prix différenciées par zone (mentionnées en V2+).
