# Phase 3 — Synchronisation offline-first & app mobile Flutter

## Objectif
Poser l'architecture **offline-first** de bout en bout : une app **Flutter** Android qui
fonctionne 100 % hors ligne (base locale chiffrée, file de sync) et un **protocole de
synchronisation** bidirectionnel côté backend avec **résolution de conflits** selon les règles
métier d'OpaysBiz.

### ⚠️ Contrainte d'environnement
Le SDK Flutter/Dart n'est pas installé sur le poste de développement actuel. Cette phase livre
donc :
- la **spécification** complète,
- le **projet mobile configuré/échafaudé** (structure Clean Architecture, `pubspec.yaml`,
  schéma DB locale, client de sync, miroir du domaine) — **à compiler avec `flutter pub get`
  une fois le SDK installé** (non compilé/exécuté ici),
- le **moteur de synchronisation côté backend** (endpoints push/pull + résolution de conflits),
  **entièrement testé** (unitaire + e2e) — c'est la partie serveur, vérifiable immédiatement.

### Critères de succès (Definition of Done)
- Backend : `npm run build` passe ; tests verts pour
  - le moteur de résolution de conflits (règles par type de donnée),
  - les endpoints `/sync/push` et `/sync/pull` (idempotence, cloisonnement tenant,
    application des changements, remontée des conflits).
- Mobile : structure de projet cohérente et documentée, prête à `flutter pub get` / `flutter run`
  (compilation à valider après installation du SDK).

## 1. Principe offline-first (rappel)
Le téléphone est la source de vérité primaire. Écritures locales instantanées, sync
opportuniste et transparente. Voir `.kiro/steering/offline-first.md`.

## 2. Protocole de synchronisation

### Modèle d'échange
Le client tient une file de modifications locales (pending queue) et un curseur `lastSyncAt`.
Chaque enregistrement synchronisable porte un **id généré côté client** (UUID) servant de clé
d'**idempotence**, et un `updatedAt`.

### `POST /sync/push` (protégé)
Le client envoie un lot de changements locaux.
```jsonc
{
  "changes": [
    { "entity": "product",        "id": "...", "updatedAt": "ISO", "data": { ... } },
    { "entity": "customer",       "id": "...", "updatedAt": "ISO", "data": { ... } },
    { "entity": "sale",           "id": "...", "updatedAt": "ISO", "data": { ... } },
    { "entity": "stock_movement", "id": "...", "updatedAt": "ISO", "data": { ... } }
  ]
}
```
Réponse : pour chaque changement, `{ id, entity, status }` où `status ∈
{ applied, skipped, merged, conflict }`, plus `serverTime`.

### `GET /sync/pull?since=ISO` (protégé)
Retourne tous les changements du **tenant** dont `updatedAt`/`createdAt` > `since` :
`{ serverTime, products[], customers[], sales[], stockMovements[] }`.

### Cloisonnement
Le `tenantId` provient exclusivement du JWT. Aucun changement ne peut écrire/lire hors du
tenant authentifié.

## 3. Résolution de conflits (règles métier)
| Type de donnée | Stratégie | Implémentation |
|----------------|-----------|----------------|
| **Ventes** (`sale`) | Conserver les deux | Insert idempotent par `id` ; jamais d'écrasement. Deux ventes distinctes = deux enregistrements. |
| **Mouvements de stock** (`stock_movement`) | Conserver les deux | Insert idempotent par `id` ; le stock dérive de la somme des mouvements. |
| **Ajustement de stock** | Last-write-wins + alerte | Mouvement `ADJUSTMENT` : conservé ; signalé pour revue (`needsReview`). |
| **Fiches produit** (`product`) | Merge des champs | Fusion champ-à-champ par `updatedAt` ; conflit signalé si les deux côtés ont modifié différemment le même champ. |
| **Crédits / clients** (`customer`) | Merge + alerte | Idem produit ; champs divergents signalés. |

Le **moteur de merge** est une logique pure (testée) : pour chaque champ, la valeur la plus
récente (`updatedAt`) l'emporte ; les champs modifiés des deux côtés avec des valeurs
différentes sont remontés dans `conflictedFields`.

## 4. App mobile Flutter (configuration)
Structure Clean Architecture (`apps/mobile/lib/`) :
```
core/
  db/            # Drift (SQLite chiffré SQLCipher) : tables locales + DAO
  sync/          # SyncClient (push/pull), pending queue, détection réseau
  network/       # client HTTP (Dio) + intercepteur JWT
domain/
  money.dart           # miroir du Money backend (entiers, anti-flottants)
  sale_calculator.dart # miroir du calcul de vente
features/
  products/ sales/ ...
main.dart
```
- **Base locale** : Drift + SQLCipher (chiffrement), tables miroir (products, customers,
  stock_movements, sales) + table `pending_sync`.
- **SyncClient** : à la détection réseau (connectivity_plus), vide la file via `/sync/push`
  puis applique `/sync/pull` ; batching + gzip ; barrière WiFi configurable.
- **Domaine** : `Money` et `computeSale` répliqués en Dart pour garantir des calculs
  identiques offline et online (mêmes règles que le backend).

## 5. Stack ajoutée
- Backend : module `sync` (aucune nouvelle dépendance).
- Mobile : `drift`, `sqlcipher_flutter_libs`, `dio`, `connectivity_plus`, `riverpod`,
  `freezed`, `uuid` (déclarées dans `pubspec.yaml`).

## 6. Limites assumées (MVP)
- Verrouillage pessimiste non requis (mono-nœud) ; idempotence par `id` suffit.
- Le `pull` est paginé par timestamp simple ; une vraie pagination par curseur viendra si besoin.
- La compilation/exécution de l'app Flutter sera validée après installation du SDK.
