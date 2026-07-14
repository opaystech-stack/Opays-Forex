# Plan de Complétude Fonctionnelle — OpaysBiz Desktop (Next.js)

**Branche** : `audit/opaysbiz-functional-completeness`
**Objectif** : audit + correctifs pour une expérience d'administration de bureau 100% complète et interactive (CRUD complet, modales de confirmation, historique/timeline, RBAC + FeatureGuard).

## 1. Audit de l'existant (pré-implémentation)

### Backend (NestJS) — endpoints réels

| Module | Endpoints réels | CRUD complet ? |
|---|---|---|
| Products | `POST /products`, `GET /products`, `GET /products/barcode/:barcode` (feature), `GET /products/:id`, `PATCH /products/:id`, `DELETE /products/:id`, `GET /products/:id/stock` | **Oui** ✅ |
| Customers | `POST /customers`, `GET /customers` | **Non** — pas de update/delete |
| Sales | `POST /sales`, `GET /sales`, `GET /sales/:id` | **Non** — pas d'annulation/delete |
| Stock | `POST /stock/movements` (roles PROPRIETAIRE/GESTIONNAIRE/MAGASINIER) | **Non** — pas de lecture/historique par produit |
| Expenses | `GET /expenses` (cloisonné), `POST /expenses/:id/validate` (role COMPTABLE) | **Non** — pas de création (reçu via sync) ni historique global |
| Subscriptions | `GET /subscription`, `GET /subscription/plans`, `POST /subscription/change` | lecture + changement plan |
| Auth | `GET /auth/me` (role présent dans le JWT) | profil + rôle |

### Frontend (Next.js) — pages Desktop

| Page | État avant correctif | CRUD | Historique | RBAC/Feature |
|---|---|---|---|---|
| `/sales` | liste seule + bouton "+ Nouvelle vente" mort | ❌ | ❌ | ❌ |
| `/customers` | liste seule + bouton mort | ❌ | ❌ | ❌ |
| `/inventory` | table produits (API `GET /products`) + bouton mort | partiel (backend complet) | ❌ | partiel |
| `/expenses` | placeholder vide | ❌ | ❌ | ❌ |
| `/reports` | 3 cartes vides placeholders | ❌ | ❌ | ❌ |
| `/settings` | pays/langue/devise + aperçu fiscal | n/a | ❌ | ❌ |

**Constat** : les pages n'ont que des vues liste avec des boutons d'action non câblés. Aucune page ne propose Modifier / Supprimer, aucune modale de confirmation, aucune timeline d'activité, et aucune gestion du masquage/désactivation des actions selon le rôle ou le plan.

## 2. Correctifs à implémenter

### 2.1 Backend — endpoints manquants (pour un CRUD réel, non simulé)

| # | Endpoint | Méthode | Rôle | But |
|---|---|---|---|---|
| B1 | `GET /stock/movements?productId=&storeId=` | GET | tous rôles authentifiés | Historique des mouvements de stock (timeline) |
| B2 | `PATCH /customers/:id` | PATCH | PROPRIETAIRE, GESTIONNAIRE | Modifier un client |
| B3 | `DELETE /customers/:id` | DELETE | PROPRIETAIRE, GESTIONNAIRE | Supprimer un client |
| B4 | `DELETE /sales/:id` | DELETE (annulation) | PROPRIETAIRE, GESTIONNAIRE | Annuler/Supprimer une vente |
| B5 | `POST /expenses` | POST | PROPRIETAIRE, GESTIONNAIRE, COMPTABLE | Créer une dépense (saisie desktop) |
| B6 | `GET /subscription` (déjà présent) | GET | — | Fournit `plan.features` pour le gating FeatureGuard côté web |

> NB : Les entités `CustomerEntity`, `SaleEntity`, `ExpenseEntity` existent. Les services `CustomersService`/`SalesService` reçoivent les méthodes `update`/`remove`/`cancel` et `ExpensesService` reçoit `create`.

### 2.2 Frontend — composants partagés

| Composant | Rôle |
|---|---|
| `components/Modal.tsx` | Modale standardisée, carte aux **angles très arrondis** (`rounded-2xl`), overlay sombre, fermeture Échap/overlay. |
| `components/ConfirmDialog.tsx` | Modale de **confirmation de sécurité** (Supprimer / Annuler) avec texte d'avertissement + bouton danger. |
| `components/usePermissions.ts` | Hook : lit `useAuth().user.role` + `useSubscription()` (`plan.features`) pour exposer `can(role)` et `hasFeature(key)` ; masque/désactive les actions. |
| `components/EmptyState.tsx` | État vide cohérent (icône + libellé + CTA). |

### 2.3 Par page

| Page | Ajouts |
|---|---|
| `/sales` | Bouton "Nouvelle vente" (modale avec lignes produit + client) ; colonne actions (👁 détail, 🗑 annuler avec ConfirmDialog) ; panneau détail avec **timeline** des lignes + montant. |
| `/customers` | Modale création/édition (nom, téléphone, note) ; actions Modifier/Supprimer (ConfirmDialog) ; détail avec **timeline** des ventes du client. |
| `/inventory` | Réutilise `GET /products` + modales création/édition produit (nom, prix, seuil, SKU, code-barres) ; actions Modifier/Supprimer ; onglet "Mouvements" = **timeline** `GET /stock/movements`. |
| `/expenses` | Formulaire création (montant, catégorie, devise, description, store) ; table avec actions Valider (role COMPTABLE) + Supprimer ; **timeline** globale. |
| `/reports` | Graphes simples (barres CSS) CA 30j, top produits, dépenses par catégorie, à partir des données réelles (`/analytics/dashboard`, `/sales`, `/expenses`). |
| `/settings` | Section "Abonnement" affichant le plan + fonctionnalités activées (badges) ; section "Mon compte" (nom, rôle, déconnexion). |

### 2.4 RBAC + FeatureGuard (côté web)

- `usePermissions().can('GESTIONNAIRE')` → affiche/masque les boutons d'écriture.
- `hasFeature('barcode_scanner')` → affiche l'action "Rechercher par code-barres" (sinon badge "Plan Pro requis").
- Les boutons d'action sont **masqués** (pas seulement désactivés) pour les rôles non autorisés, conformément à la spec.

## 3. Modèles de composants (angles très arrondis)

```tsx
<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
  <div className="w-full max-w-md rounded-[1.5rem] bg-white shadow-2xl p-6">
    {/* carte aux angles très arrondis */}
  </div>
</div>
```

## 4. Validation

- `cd apps/web && npm run build` → 0 erreur.
- `cd apps/backend && npx jest --config ./test/jest-e2e.json ...` → les tests existants restent verts (ajout de tests sur les nouveaux endpoints B1–B6).
- Commit local puis **fusion sur `main`** (branche locale, push désactivé).
