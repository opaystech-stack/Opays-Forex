# Phase 8 — Agents IA autonomes & Marketplace B2B

## Objectif
Rendre OpaysBiz proactif via un **framework d'agents IA** modulaires (activables par tenant,
produisant recommandations et actions), et amorcer la **marketplace B2B** (offres inter-tenants
et commandes).

### Critères de succès (DoD)
- `npm run build` passe ; tests verts.
- **Agents** : registre listable, activation/désactivation par tenant, exécution renvoyant des
  recommandations exploitables ; logique de recommandation **pure et testée**.
- **Marketplace** : un tenant publie une offre, un autre la parcourt (lecture inter-tenant
  volontaire) et passe commande ; les commandes sont visibles du seul acheteur et du vendeur.
- Cloisonnement préservé là où il doit l'être (config agents, commandes).

## 1. Framework d'agents
- **AgentConfig** : `tenantId`, `agentKey`, `enabled`. Désactivé ⇒ l'exécution est refusée.
- **Agents fournis (MVP de la vision)** :
  - `restock-advisor` (Conseiller/réappro) : à partir de la vélocité de vente, du stock courant
    et du délai de réapprovisionnement → quantité conseillée à commander.
  - `inactive-customers` (Commercial) : clients sans achat depuis N jours → cibles de relance.
  - `credit-recovery` (Recouvrement) : crédits en retard → relances (réutilise le moteur de
    notifications de la Phase 5).
- **Logique pure testée** (`agents/domain/`) :
  - `recommendReorderQty({ dailyVelocity, currentStock, leadTimeDays, safetyDays })`.
  - `findInactiveCustomers(customers, now, inactivityDays)`.
- **Endpoints** (protégés, tenant-aware) :
  - `GET /agents` : liste des agents + état activé.
  - `POST /agents/:key/toggle` `{ enabled }`.
  - `POST /agents/:key/run` : exécute l'agent → recommandations / résumé d'actions.

## 2. Marketplace B2B
- **MarketplaceListing** : `id`, `sellerTenantId`, `productName`, `description?`,
  `unitPriceMinor`, `currency`, `minQuantity`, `active`.
- **MarketplaceOrder** : `id`, `buyerTenantId`, `sellerTenantId`, `listingId`, `quantity`,
  `totalMinor`, `status` (`PLACED`/`ACCEPTED`/`SHIPPED`/`CANCELLED`).
- **Règles** :
  - Les offres `active` sont visibles de **tous les tenants authentifiés** (marketplace = espace
    partagé volontaire) ; on n'expose pas ses propres offres dans le flux d'achat (`excludeOwn`).
  - Une commande respecte `minQuantity` ; `totalMinor = unitPriceMinor × quantity`.
  - Une commande est visible du **seul acheteur** (`buyerTenantId`) et du **seul vendeur**
    (`sellerTenantId`) ; un tiers ne la voit pas.
  - Le vendeur fait évoluer le statut (`accept`/`ship`/`cancel`).
- **Endpoints** :
  - `POST /marketplace/listings` (vendeur), `GET /marketplace/listings` (parcours, `?excludeOwn=`),
    `GET /marketplace/listings/mine`.
  - `POST /marketplace/orders` `{ listingId, quantity }` (acheteur),
    `GET /marketplace/orders` (mes commandes d'achat), `GET /marketplace/orders/received`
    (commandes reçues en tant que vendeur), `POST /marketplace/orders/:id/status` `{ status }`.

## 3. Sécurité
JWT requis partout. La config des agents et les commandes restent cloisonnées par tenant
(acheteur/vendeur). Seules les **offres actives** franchissent volontairement la frontière de
tenant (nature même d'une marketplace).

## 4. Hors périmètre (différé)
Exécution réellement autonome planifiée (cron/queue), scoring de crédit IA, paiements
marketplace, notation vendeurs, logistique — phases 9/10.
