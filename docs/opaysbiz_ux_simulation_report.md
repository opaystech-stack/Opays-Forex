# Rapport d'audit & implémentation — UX Simulator multi-boutiques import/export

**Projet** : OpaysBiz  
**Branche** : `feat/opaysbiz-multi-store-logistics-rh`  
**Date** : 2026-07-15  
**Auteur** : Hermes Agent (CTO office)  

---

## 1. Objectif

Simuler le parcours d'un client commerçant gérant plusieurs boutiques, du stock importé (Chine/Dubaï) et des équipes, afin d'identifier les manques de sécurité et de complétude, puis implémenter :

1. La **gestion d'équipe / RH** (invite, modification, suspension/réactivation).
2. Les **transferts de stock inter-boutiques** (initier, expédier, réceptionner, annuler).
3. La **sécurisation RBAC** côté API et côté front (redirection des rôles non autorisés).

---

## 2. Scénario de simulation — 5 rôles clés

| Rôle | Besoin métier | Accès autorisé | Accès bloqué / redirigé |
|---|---|---|---|
| **Admin / CEO** | Supervision financière globale | Tout | — |
| **Gérant** | Pilotage de succursale, RH local | Équipe, Logistique, Rapports, Ventes, Stock | — |
| **Logisticien** | Réception import, transferts de stock | Logistique, Stock | Équipe, Rapports financiers |
| **Comptable** | Rapprochements, dépenses, trésorerie | Rapports, Dépenses | Équipe, Logistique |
| **Vendeur** | Vente rapide, dette client | Ventes, Clients, Dashboard | Équipe, Logistique, Rapports |

---

## 3. Sécurisation RBAC

### 3.1 Backend (NestJS)

- `TeamController` décoré avec `@Roles(PROPRIETAIRE, GESTIONNAIRE, SUPER_ADMIN)` au niveau classe.
- `TransfersController` : création/expédition/réception/annulation limitées à `PROPRIETAIRE`, `GESTIONNAIRE`, `MAGASINIER`, **LOGISTICIEN**.
- `StoresController` : création/modification réservées aux rôles de pilotage.
- `ReportsPage` frontend redirige `CAISSIER`, `MAGASINIER`, `LOGISTICIEN` vers `/dashboard`.
- `TeamPage` frontend redirige tout rôle non `canWrite` (`PROPRIETAIRE`/`GESTIONNAIRE`).
- `LogisticsPage` frontend autorise `LOGISTICIEN`, `GESTIONNAIRE`, `PROPRIETAIRE`.

### 3.2 Tests de sécurité

- Test 6 : un `CAISSIER` reçoit `403` sur `/team/invite` et `/transfers`.
- Test 7 : un `LOGISTICIEN` peut créer et expédier un transfert (`201`/`200`).

---

## 4. Gestion d'équipe / RH

### Backend

- `UserEntity.isActive` (boolean, default `true`) ajouté pour suspension/réactivation.
- `InviteUserDto`, `UpdateTeamMemberDto` créés.
- `TeamController` + `TeamService` + `TeamModule` créés et enregistrés dans `AppModule`.
- Endpoints :
  - `POST /team/invite`
  - `GET /team`
  - `PATCH /team/:id`
  - `DELETE /team/:id` (Admin/Propriétaire uniquement)

### Frontend

- Page `/team` (Next.js App Router) avec :
  - liste des collaborateurs,
  - badge actif/suspendu,
  - bouton **Inviter** (nom, téléphone, rôle),
  - bouton **Modifier** (nom + rôle),
  - bouton **Suspendre / Réactiver** en un clic,
  - bouton **Supprimer** (confirm).
  - redirection si rôle non autorisé.

---

## 5. Transferts de stock inter-boutiques

### Base de données

La table `stock_transfers` existait déjà dans `apps/backend/src/transfers/transfer.entity.ts` avec :

| Champ | Type | Description |
|---|---|---|
| `id` | UUID | Identifiant du transfert |
| `tenantId` | UUID | Cloisonnement |
| `productId` | UUID | Produit transféré |
| `fromStoreId` | UUID | Boutique source |
| `toStoreId` | UUID | Boutique destination |
| `quantity` | integer | Quantité |
| `unitCostMinor` | integer | Coût unitaire figé à l'expédition |
| `status` | enum | `PENDING`, `IN_TRANSIT`, `RECEIVED`, `CANCELLED` |
| `shippedAt` / `receivedAt` / `cancelledAt` | datetime | Timestamps |

### API

- `POST /transfers` — créer un transfert PENDING.
- `GET /transfers` — lister les transferts du tenant.
- `GET /transfers/:id` — détail.
- `POST /transfers/:id/ship` — PENDING → IN_TRANSIT, déduit le stock source.
- `POST /transfers/:id/receive` — IN_TRANSIT → RECEIVED, ajoute au stock destination.
- `POST /transfers/:id/cancel` — PENDING/IN_TRANSIT → CANCELLED, restitue le stock si expédié.

### Frontend

- Page `/logistics` avec :
  - liste des transferts et leur statut coloré,
  - actions contextuelles (Expédier / Réceptionner / Annuler),
  - modale de création (produit, source, destination, quantité),
  - redirection si rôle non autorisé.

---

## 6. Bug corrigé : valorisation CMUP/FIFO

**Problème** : `StockService.getQuantity()` et `getStockSummary()` lisaient les mouvements en `DESC` alors que `valuate()` attend l'ordre chronologique `ASC`. Conséquence : erreur `Stock insuffisant pour la valorisation (CMUP)` dès qu'un mouvement OUT précédait un IN dans la lecture.

**Correction** : lecture explicite `order: { seq: 'ASC' }` dans les deux méthodes.

---

## 7. Tests

### Suite e2e dédiée

Fichier : `apps/backend/test/multi-store-logistics-rh.e2e-spec.ts`

| # | Test | Résultat |
|---|---|---|
| 1 | Créer un transfert PENDING | ✅ |
| 2 | Refuser source = destination | ✅ |
| 3 | Expédier → déduit source, IN_TRANSIT | ✅ |
| 4 | Réceptionner → ajoute destination, RECEIVED | ✅ |
| 5 | Inviter, modifier, suspendre un collaborateur | ✅ |
| 6 | Vendeur bloqué sur Team et Transfers | ✅ |
| 7 | Logisticien peut créer et expédier | ✅ |

### Suite complète backend

```
Test Suites: 20 passed, 20 total
Tests:       118 passed, 118 total
```

Aucune régression constatée sur les suites OIP, feature-flags, sector-profiles, sécurité, etc.

### Build frontend

```
Next.js 14.2.35 — 23 routes compilées
Build 0 erreur
```

---

## 8. Fichiers modifiés / créés

### Backend
- `apps/backend/src/auth/user.entity.ts` (+`isActive`)
- `apps/backend/src/auth/dto/team.dto.ts` (nouveau)
- `apps/backend/src/team/team.controller.ts` (nouveau)
- `apps/backend/src/team/team.service.ts` (nouveau)
- `apps/backend/src/team/team.module.ts` (nouveau)
- `apps/backend/src/app.module.ts` (+TeamModule)
- `apps/backend/src/transfers/transfers.controller.ts` (+LOGISTICIEN)
- `apps/backend/src/stock/stock.service.ts` (fix ordre ASC)

### Frontend
- `apps/web/lib/api.ts` (+team, +transfers, +stores)
- `apps/web/app/team/page.tsx` (nouveau)
- `apps/web/app/logistics/page.tsx` (nouveau)
- `apps/web/app/components/Sidebar.tsx` (+Équipe, +Logistique)
- `apps/web/app/reports/page.tsx` (redirection RBAC)

### Tests / docs
- `apps/backend/test/multi-store-logistics-rh.e2e-spec.ts` (nouveau)
- `docs/opaysbiz_ux_simulation_report.md` (ce rapport)

---

## 9. Recommandations

1. **Middleware serveur** : le redirect côté client suffit pour la démo mais ne remplace pas la garde API. Maintenir `@Roles()` sur tous les endpoints sensibles.
2. **Multi-tenant strict** : vérifier que `TeamService` et `TransfersService` filtrent toujours par `tenantId` (déjà en place).
3. **Emails/SMS d'invitation** : le backend crée le compte avec un mot de passe temporaire ; il faudrait envoyer un lien de définition de mot de passe par SMS.
4. **Workflows avancés** : ajouter la validation en deux étapes (expédition par source, réception par destination avec code PIN ou scan QR).

---

## 10. Conclusion

La simulation a permis d'identifier et de combler les lacunes RH et logistiques d'OpaysBiz. La plateforme supporte désormais le scénario multi-boutique import/export avec une sécurité RBAC côté API et une expérience mobile-first cohérente. Le build et les tests passent à 100%.
