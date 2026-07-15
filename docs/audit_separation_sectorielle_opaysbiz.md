# Audit de cloisonnement sectoriel — OpaysBiz

**Branche** : `audit/opaysbiz-sector-isolation`  
**Date** : 2026-07-15  
**Auteur** : Hermes Agent (CTO office)  

---

## 1. Objectif de l'audit

S'assurer que les profils sectoriels (Restaurant, Boutique, Pharmacie, etc.) sont hermétiquement séparés :

- chaque tenant accède uniquement aux entités et opérations déclarées pour son secteur dans le Manifeste OIP ;
- l'onboarding enregistre correctement la catégorie du commerce en base de données ;
- l'accueil mobile adapte ses 4 boutons d'action rapide au couple **Rôle × Secteur**.

---

## 2. Schéma d'isolation des bases de données

### Niveau 1 : Tenant isolation

Toutes les entités métier (ventes, clients, stock, factures, transferts, dépenses) possèdent un champ `tenantId` (UUID). Les repositories et services filtrent systématiquement par ce champ. Le tenant est dérivé du JWT (`JwtAuthGuard` → `TenantId` decorator).

### Niveau 2 : Store isolation (multi-boutique)

Les entités de stock, ventes, transferts et dépenses supportent un `storeId` optionnel. Le `StoreScopeGuard` (déjà en place) permet de restreindre l'accès à une boutique spécifique lorsqu'une route est décorée avec `@StoreId()`.

### Niveau 3 : Sector isolation (ADR-012)

Le champ `TenantEntity.sector` pilote le **profil sectoriel** du Manifeste OIP. La génération du manifeste filtre les entités via `isEntityEnabled(profile, entity)`.

```
TenantEntity.sector
        │
        ▼
SectorProfile (BOUTIQUE | RESTAURANT | PHARMACIE | ...)
        │
        ├── enabledEntities  → entités visibles dans le manifeste
        ├── hiddenEntities   → entités masquées / interdites
        ├── dictionary       → mapping jargon métier → entités OIP
        └── extraFields      → champs spécifiques au métier
```

---

## 3. Dictionnaire des manifestes OIP par type de boutique

### 3.1 Source de vérité

Les entités du manifeste sont déclarées dans `apps/backend/src/oip/entities/manifest.entities.ts`.
Les profils sectoriels sont définis dans `apps/backend/src/oip/domain/sector-profiles.ts`.

### 3.2 Profils audités

| Profil | Entités activées | Entité masquée | Dictionnaire métier | Champs métier |
|---|---|---|---|---|
| **BOUTIQUE** | `customer`, `product`, `sale`, `invoice`, `stock`, `supplier`, `expense` | — | client→customer, article→product, marchandise→product, vente→sale, facture→invoice, dette→customer.debt | `product.barcode`, `product.size`, `product.color` |
| **RESTAURANT** | `customer`, `product`, `sale`, `invoice`, `stock`, `supplier`, `expense` | — | table→sale.tableId, plat→product, menu→product.bundle, addition→invoice, serveur→user.cashier | `sale.tableId`, `sale.coverCount`, `product.preparationTimeMin` |
| **PHARMACIE** | `customer`, `product`, `sale`, `invoice`, `stock`, `supplier` | `expense` | patient→customer, medicament→product, ordonnance→sale.prescriptionId, mutuelle→customer.insurance | `product.expiryDate`, `product.batchNumber`, `customer.insuranceNumber`, `sale.prescriptionId` |

### 3.3 Cloisonnement opérationnel

`ExecutionService.execute()` applique trois gardes successifs :

1. **UNKNOWN_ENTITY** : l'entité doit exister dans `manifest.entities` du tenant.
2. **UNKNOWN_OPERATION** : l'opération doit être déclarée pour cette entité.
3. **FORBIDDEN_ROLE** : si `actorRole` est fourni, il doit être dans `opDef.roles`.

Conséquence : une Pharmacie qui tente d'appeler `expense.read` obtient `UNKNOWN_ENTITY` car `expense` est masqué dans son manifeste. Un Restaurant qui tente `stockCount.read` obtient également `UNKNOWN_ENTITY`.

### 3.4 Tests de cloisonnement existants

Fichier : `apps/backend/test/oip-sector-profiles.e2e-spec.ts`

| # | Test | Attendu | Résultat |
|---|---|---|---|
| 1 | Manifeste générique sans `actorId` | Toutes entités visibles | ✅ |
| 2 | Boutique | `expense` + `stock` visibles, barcode dans extraFields | ✅ |
| 3 | Restaurant | dictionnaire `table` présent | ✅ |
| 4 | Pharmacie | `expense` masqué, dictionnaire `patient` présent | ✅ |
| 5 | Restaurant → `stockCount.read` | `UNKNOWN_ENTITY` | ✅ |
| 6 | Pharmacie → `expense.read` | `UNKNOWN_ENTITY` | ✅ |

---

## 4. Adaptation des interfaces mobiles selon le secteur

### 4.1 Onboarding

L'endpoint `POST /api/auth/onboarding` enregistre :

- le **secteur** dans `TenantEntity.sector` (`sector: dto.sector`) ;
- le **rôle** dans `UserEntity.role`.

Le frontend `/onboarding` stocke également le couple dans `localStorage` (`opb_onboarded_role`, `opb_onboarded_sector`) pour persister l'expérience entre les rechargements.

### 4.2 Accueil mobile — couple (Rôle × Secteur)

Fichier : `apps/web/app/dashboard/page.tsx`

Le dictionnaire `QUICK_ACTIONS` est maintenant une matrice `Record<HomeRole, Record<HomeSector, QuickAction[]>>`.

Exemples validés :

| Rôle | Secteur | Bouton 1 | Bouton 2 | Bouton 3 | Bouton 4 |
|---|---|---|---|---|---|
| Logisticien | Boutique | Ravitaillement | Importation | Scan Colis | Alertes Rupture |
| Logisticien | Pharmacie | Ravitaillement | Péremption Médicaments | Scan Code-barres Ordonnance | Alertes Rupture |
| Logisticien | Restaurant | Réception Marchandise | Gestion Fournisseur | Péremption Ingrédients | Alertes Rupture |
| Vendeur | Restaurant | Nouvelle Commande | Gestion Table | Imprimer Ticket Cuisine | Liste Clients |
| Vendeur | Pharmacie | Nouvelle Vente | Scan Ordonnance | Scan Médicament | Liste Patients |
| Comptable | Restaurant | Clôture de Caisse | Enregistrer Dépense | Chiffre par Table | Export Rapports |
| Gérant | Restaurant | Rapport de Ventes | Gestion Stock Cuisine | Paramètres Salle | Gouvernance IA |

---

## 5. Recommandations

1. **Feature flags sectoriels** : lier `defaultFeatures` du profil à l'abonnement du tenant afin d'activer automatiquement `whatsapp_orders_auto` pour les restaurants, `barcode_scanner` pour les boutiques, etc.
2. **Validation des extraFields** : étendre les DTO backend (`CreateProductDto`, `CreateSaleDto`) pour accepter et persister les champs métier (`tableId`, `expiryDate`, `prescriptionId`) en fonction du secteur.
3. **Tests supplémentaires** : ajouter des tests e2e vérifiant que deux tenants de secteurs différents ne peuvent pas lire/mutuer les données de l'autre via l'API OIP (cross-tenant isolation).
4. **Migration de production** : si `TenantEntity.sector` est `NULL`, fallback générique ; prévoir un script de rétro-attribution des secteurs après onboarding.

---

## 6. Conclusion

Le cloisonnement sectoriel est **fonctionnel et testé** :

- les manifestes OIP filtrent bien les entités par `TenantEntity.sector` ;
- les requêtes transversales sont rejetées avec `UNKNOWN_ENTITY` ;
- l'onboarding persiste le secteur en base et en local ;
- l'accueil mobile s'adapte désormais au couple **Rôle × Secteur**.

Le build Next.js et la suite de tests backend passent à 100%.
