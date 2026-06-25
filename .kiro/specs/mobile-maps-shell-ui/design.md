# Design Document

## Overview

Cette spec définit la **Coquille_Maps** : la coquille de mise en page (« shell UI ») de l'App_Mobile
OpaysBiz, inspirée de l'ergonomie de Google Maps. La coquille est une **couche d'assemblage purement
présentationnelle** : elle dispose six régions à l'écran, adapte leur contenu au Role_Connecte, et
**branche** des comportements métier/IA déjà spécifiés et implémentés ailleurs, sans les ré-implémenter.

Le principe directeur de conception est **« la coquille décide de la mise en page, le domaine décide
de la logique, la data fait l'I/O »** :

- La **couche `presentation`** contient la coquille (conteneur + six régions + stores Zustand d'état UI).
  Aucun appel réseau direct ni logique métier n'y figure (Req. 1.6, 13.2).
- La **couche `domain`** fournit des **fonctions pures** qui décident *quoi* afficher selon le rôle :
  configuration de la coquille (action de l'avatar, chips, destination du bouton rôle — Req. 11),
  filtrage RBAC/gating du Menu_Plus (Req. 10), validation/formatage des montants OHADA (Req. 15),
  validation de requête de recherche (Req. 2), sélection de point d'ancrage du tiroir (Req. 7),
  séquencement de la file de notifications (Req. 6).
- La **couche `data`** est consommée **telle quelle** via les abstractions existantes :
  `WhatsAppProvider` / `InvoiceSharingService` (Req. 5), `VoiceGatekeeper` (Req. 9),
  `SemanticQueryClient` / Routeur_Semantique (Req. 2), `ActiveStoreService` (Req. 3),
  `SyncEngine` + File_Sync (Req. 13), `RbacGuard` + moteur RBAC (Req. 3, 10), moteur de `gating` (Req. 10).

Le seul ajout de dépendance native est **`@gorhom/bottom-sheet`** pour le Tiroir_Inferieur (Req. 7.1,
16.3). Ses pairs `react-native-gesture-handler` et `react-native-reanimated` sont **déjà présents** dans
`apps/mobile/node_modules` (voir « Décisions de conception »).

Les piliers non négociables sont respectés : **offline-first** (aucun message « connexion requise »,
écriture locale d'abord via File_Sync — Req. 13), **mobile-first sur Appareil_Reference** (Android 10+,
3 Go RAM, 8 cœurs ≤ 2,0 GHz ; cible 60 fps, moyenne ≥ 58 fps, ≤ 1 % d'images > 16,7 ms, budgets de
latence — Req. 14 ; repli en animations réduites < 58 fps ou si ≤ 2 Go de RAM), **français d'abord**
(libellés et messages FR — Req. 6, 12.5),
**conformité OHADA** (montants en unités mineures entières, jamais de flottant — Req. 15), et
**accessibilité** (cibles ≥ 48 dp, micro ≥ 96 dp, contraste WCAG, tokens uniques — Req. 12).

### Périmètre

| Dans le périmètre | Hors périmètre (consommé, déjà spécifié) |
|-------------------|------------------------------------------|
| Conteneur de coquille + 6 régions | Flux vocal complet (`mobile-voice-first-ui`) |
| Adaptation au rôle (config dérivée) | Recherche RAG / Routeur_Semantique (`intelligent-stock-rag-ocr`) |
| Stores Zustand d'état UI de la coquille | RBAC 7 rôles, multi-magasins, gating (`mobile-expo-rewrite`) |
| Câblage vers les abstractions existantes | Génération de facture, sync engine, persistance |
| Intégration `@gorhom/bottom-sheet` | Écrans de destination (POS, Stock, Comptabilité, profil…) |

## Architecture

### Place dans la Clean Architecture

```mermaid
flowchart TB
    subgraph PR["presentation (couche UI — cette spec)"]
        SHELL["MapsShell (conteneur)"]
        subgraph REG["Six Régions"]
            H["En_Tete (SearchBar + Avatar)"]
            C["Liste_Chips"]
            FAB["Bouton_WhatsApp (FAB)"]
            SB["Snackbar_Contextuelle"]
            BS["Tiroir_Inferieur (@gorhom/bottom-sheet)"]
            NAV["Barre_Navigation (Rôle / Micro / Plus)"]
        end
        STORES["Stores Zustand: shell, snackbar, bottomSheet, syncStatus, mic"]
    end

    subgraph DO["domain (fonctions pures — décisions)"]
        SHELLCFG["shell.ts: deriveShellConfig (avatar/chips/bouton rôle)"]
        DASH["dashboard.ts / rbac.ts / gating.ts (Menu_Plus)"]
        MONEY["money.ts: validation + formatage OHADA"]
        NOTIF["notification.ts: file de Snackbar"]
        SHEET["bottom-sheet.ts: résolution d'ancrage"]
        SEARCH["search.ts: validation de requête"]
    end

    subgraph DA["data (I/O — abstractions existantes)"]
        WA["InvoiceSharingService / WhatsAppProvider"]
        VG["VoiceGatekeeper (Gatekeeper_Vocal)"]
        SQ["SemanticQueryClient (Routeur_Semantique)"]
        AS["ActiveStoreService (Selecteur_Magasin)"]
        SY["SyncEngine + File_Sync"]
        RB["RbacGuard"]
    end

    SHELL --> REG
    REG --> STORES
    STORES --> DO
    REG --> DO
    STORES --> DA
    DO -. types .-> DA
```

**Règle de dépendance** : `presentation → domain → (types) data`. Les composants de région ne font
jamais d'I/O ; ils lisent l'état des stores et délèguent toute action à un service de la couche data
injecté (via props/hook), jamais à un fournisseur concret (Req. 1.6, 5.7, 9.10, 13.2, 13.3).

### Arborescence des fichiers (nouveaux)

```
apps/mobile/
├── app/
│   └── accueil.tsx                      # MODIFIÉ : monte <MapsShell/> (écran principal)
├── src/
│   ├── domain/
│   │   ├── shell.ts                     # deriveShellConfig + types (pur)
│   │   ├── shell.node.test.ts
│   │   ├── notification.ts              # file de Snackbar (pur)
│   │   ├── notification.node.test.ts
│   │   ├── bottom-sheet.ts             # résolution d'ancrage (pur)
│   │   ├── bottom-sheet.node.test.ts
│   │   ├── search.ts                    # validation/normalisation de requête (pur)
│   │   ├── search.node.test.ts
│   │   └── money.ts                     # MODIFIÉ : + formatAmountMinor, mulMoney, subMoney
│   └── presentation/
│       ├── stores/
│       │   ├── shell-store.ts           # config dérivée + rôle/magasin courant
│       │   ├── snackbar-store.ts        # file de Notification_Urgente + timers
│       │   ├── bottom-sheet-store.ts    # index d'ancrage + données contextuelles + micro
│       │   └── sync-status-store.ts     # indicateur de sync (non bloquant)
│       └── shell/
│           ├── MapsShell.tsx            # conteneur des 6 régions
│           ├── Header.tsx               # En_Tete
│           ├── SearchBar.tsx            # Barre_Recherche
│           ├── UserAvatar.tsx           # Avatar_Utilisateur (adaptatif)
│           ├── StoreSelector.tsx        # Selecteur_Magasin
│           ├── ChipsList.tsx            # Liste_Chips
│           ├── WhatsAppFab.tsx          # Bouton_WhatsApp
│           ├── ContextualSnackbar.tsx   # Snackbar_Contextuelle
│           ├── BottomSheet.tsx          # Tiroir_Inferieur (@gorhom/bottom-sheet)
│           ├── NavBar.tsx               # Barre_Navigation
│           ├── RoleButton.tsx           # Bouton_Role
│           ├── MorePlusMenu.tsx         # Menu_Plus
│           ├── SyncStatusIndicator.tsx  # indicateur de synchronisation
│           └── region-ids.ts            # identifiants stables des 6 Region (tests Req. 16.4/16.5)
└── package.json                         # MODIFIÉ : + "@gorhom/bottom-sheet": "5.x.y" (épinglé)
```

### Cycle de vie & flux de données

1. À l'ouverture de `/accueil`, `MapsShell` lit le `TenantContext` (`useSessionStore`) et résout le
   Magasin_Actif via `ActiveStoreService` au démarrage : si le dernier Magasin_Actif mémorisé reste
   accessible selon le RBAC, il est **restauré** (Req. 3.6) ; s'il n'est plus accessible, l'app
   **bascule automatiquement sur le premier magasin disponible** accessible (Req. 3.9) ; si aucun
   magasin n'est accessible, l'app **redirige vers l'onboarding de création de magasin** (Req. 3.10).
   La configuration est ensuite calculée via `deriveShellConfig` (domaine pur, instantané) → alimente
   `useShellStore`.
2. Chaque région lit sa tranche de config/état et se rend. La coquille **monte structurellement en
   permanence les six régions** dès l'ouverture, en réservant l'emplacement de chacune (aucun saut de
   mise en page / CLS) : une région inactive (Snackbar_Contextuelle sans Notification_Urgente,
   Liste_Chips sans Chip) **reste montée** mais avec hauteur = 0 et opacité = 0 (Req. 1.1, 1.2).
3. Les interactions délèguent : recherche → `SemanticQueryClient` ; avatar → `ActiveStoreService` ou
   navigation profil ; FAB → `InvoiceSharingService` ; micro → `VoiceGatekeeper` + élévation du tiroir ;
   notifications → `useSnackbarStore` ; navigation → Expo Router.
4. Tout changement de Magasin_Actif (via `ActiveStoreService.switchActiveStore`) met à jour
   `useSessionStore`, ce qui **recalcule** `deriveShellConfig` et ré-adapte les régions (Req. 11.2).

### Décisions de conception notables

1. **`@gorhom/bottom-sheet` (version épinglée exacte)** — Choisi car standard de fait pour un bottom
   sheet fluide (cible 60 fps, moyenne ≥ 58 fps, ≤ 1 % d'images > 16,7 ms sur Appareil_Reference)
   piloté par gestes sur React Native, adossé à `react-native-reanimated` /
   `react-native-gesture-handler` (déjà installés). La version sera **épinglée** (`MAJEUR.MINEUR.CORRECTIF`,
   sans `^`/`~`) dans `apps/mobile/package.json` (Req. 16.3) et compatible RN 0.85 / React 19. Le
   `GestureHandlerRootView` et le `BottomSheetModalProvider` seront montés au niveau du layout racine
   (`app/_layout.tsx`). Aucune autre dépendance native n'est introduite (périmètre).
2. **Configuration de coquille = fonction pure** — `deriveShellConfig` (domaine) reproduit le motif
   éprouvé de `deriveDashboard` : elle ne mute rien, est triviale à tester (PBT), et garantit que les
   trois éléments adaptatifs (avatar, chips, bouton rôle) sont configurés ensemble en un seul calcul
   (Req. 11.1) et qu'aucune région ne reste vide (configuration par défaut — Req. 11.3, 11.4).
3. **OHADA — montants entiers non signés** — La coquille ne stocke/transporte jamais de flottant ni de
   montant négatif. Tout montant est un `amountMinor: number` entier **non signé** (≥ 0, plage
   `0..999 999 999 999`) validé par `isValidAmount` ; l'affichage passe par `formatAmountMinor` qui
   **préserve la valeur entière source** (Req. 15.1–15.3). Le sens d'une opération (remboursement,
   correction, débit/crédit, entrée/sortie) est porté par un **indicateur de type distinct**
   (`MoneyDirection`), jamais par le signe du montant. Les valeurs invalides (fractionnaires, négatives,
   hors plage) sont rejetées sans muter l'état (Req. 15.4).
4. **Offline-first par construction** — Aucune région n'attend de réponse réseau pour se rendre ou
   répondre. Les actions à propagation réseau passent par File_Sync (écriture locale d'abord), et
   l'indicateur de sync est **observationnel et non bloquant** (Req. 13). La recherche hors-ligne est
   routée vers le moteur local par le Routeur_Semantique (Req. 2.6) — la coquille ne décide pas du
   routage, elle transmet seulement la requête.
5. **Identité des régions** — `region-ids.ts` expose six identifiants stables (`testID` +
   `accessibilityLabel` FR). Les tests de présentation vérifient que **exactement** ces six régions
   sont présentes et identifiables (Req. 16.4) et que l'ensemble rendu correspond à l'ensemble
   autorisé pour le rôle (Req. 16.5).

## Components and Interfaces

### Couche domaine (fonctions pures)

#### `domain/shell.ts` — configuration adaptative de la coquille

```typescript
import type { Role } from './rbac';

/** Destination de navigation du Bouton_Role (route Expo Router + libellé ≤ 20 car. + picto). */
export interface RoleButtonTarget {
  readonly route: string;            // ex. '/pos', '/stock', '/comptabilite'
  readonly labelFr: string;          // ≤ 20 caractères (Req. 8.4)
  readonly icon: string;             // identifiant de picto
  readonly enabled: boolean;         // false ⇒ bouton désactivé (Req. 8.7)
}

/** Action déclenchée par l'Avatar_Utilisateur (Req. 3). */
export type AvatarAction =
  | { readonly kind: 'store_selector' }                       // Patron + ≥ 2 magasins (Req. 3.1)
  | { readonly kind: 'profile'; readonly noticeFr: string | null }; // profil, + message éventuel (3.2/3.5/3.8)

/** Descripteur d'un Chip de la Liste_Chips. */
export interface ChipDescriptor {
  readonly id: string;
  readonly labelFr: string;
  readonly kind: 'category' | 'stock_alert' | 'transfer' | 'time_period'
    | 'expense' | 'overdue_credit' | 'local_purchase' | 'monitoring' | 'generic';
}

/** Indique si le Role_Connecte a pu être déterminé (Req. 11.4). */
export type RoleResolution = 'resolved' | 'indeterminate';

/** Configuration complète de la coquille pour un rôle (sortie unique — Req. 11.1). */
export interface ShellConfig {
  readonly avatarAction: AvatarAction;
  readonly chips: readonly ChipDescriptor[];   // 0..10 (Req. 4.2-4.8) ; PEUT être vide pour un rôle légitimement sans chip ⇒ Liste_Chips masquée (hauteur=0, Req. 4.12/11.3)
  readonly roleButton: RoleButtonTarget;
  readonly resolution: RoleResolution;
}

/** Entrée du calcul de configuration. */
export interface ShellConfigInput {
  /** Rôles de l'utilisateur pour le magasin actif (0..n). `null`/vide ⇒ rôle indéterminé (Req. 11.4). */
  readonly roles: readonly Role[];
  /** Nombre de magasins accessibles à l'utilisateur dans le tenant (Req. 3.1, 3.5, 3.8). */
  readonly accessibleStoreCount: number;
}

/**
 * Décide simultanément l'action de l'avatar, les chips et la destination du bouton rôle (Req. 11.1).
 * Fonction PURE : aucune I/O, aucun effet de bord. Garantit qu'aucune région adaptative n'est vide
 * (configuration par défaut si rôle indéterminé ou sans config dédiée — Req. 11.3, 11.4).
 */
export function deriveShellConfig(input: ShellConfigInput): ShellConfig;

/** Sous-décision isolée et testable : action de l'avatar (Req. 3.1, 3.2, 3.5, 3.8). */
export function resolveAvatarAction(roles: readonly Role[], accessibleStoreCount: number): AvatarAction;

/** Chips dédiés au rôle (0..10) ; liste vide possible pour un rôle légitimement sans chip ⇒ Liste_Chips masquée (Req. 4.2-4.8, 4.12, 11.3). */
export function chipsForRole(role: Role | null): readonly ChipDescriptor[];

/** Destination principale du rôle, ou bouton désactivé si aucune (Req. 8.1-8.7). */
export function roleButtonTargetForRole(role: Role | null): RoleButtonTarget;
```

Règles encodées :
- **Avatar** : `store_selector` si `isRolePatron(roles)` (réutilise `domain/multi-store.ts`) **et**
  `accessibleStoreCount >= 2` ; sinon `profile`. Si `accessibleStoreCount === 0`, `profile` avec
  `noticeFr` non nul (« aucun magasin accessible » — Req. 3.8). Un seul magasin ⇒ `profile` (Req. 3.5).
- **Chips** (table fermée sur les 7 rôles, ≤ 10, Req. 4.2-4.8) :
  - `owner` (Patron) → « Alertes stock » (`stock_alert`), « Dépenses » (`expense`), « Crédits en retard » (`overdue_credit`) ;
  - `cashier` (Caissier) → catégories de vente rapides (`category`, ex. « Jus », « Habits ») ;
  - `manager` (Gestionnaire) → « Alertes stock » (`stock_alert`), « Achat local » (`local_purchase`) ;
  - `super_admin` (Super Admin) → raccourcis de monitoring (`monitoring`), **aucune finance** ;
  - `sales_rep` (Commercial/Vendeur) → catégories produit (`category`) ;
  - `stock_keeper` (Magasinier) → alertes stock + transferts (`stock_alert`, `transfer`) ;
  - `accountant` (Comptable) → périodes temporelles (`time_period`).
  Un rôle sans chip défini renvoie une **liste vide** (Liste_Chips masquée, Req. 4.12/11.3).
- **Bouton rôle** (table fermée sur les 7 rôles, libellé ≤ 20 car., Req. 8.1-8.8) :
  - `owner` → `/tableau-de-bord` « Tableau de bord » (Dashboard consolidé, accès total) ;
  - `cashier` → `/pos` « Caisse » (POS / Caisse) ;
  - `manager` → `/caisse-stock` « Caisse + Stock » (écran combiné) ;
  - `super_admin` → `/monitoring` « Monitoring » (système et tenants, **aucune donnée financière**) ;
  - `sales_rep` → `/pos` « Vendre » ;
  - `stock_keeper` → `/stock` « Stock » ;
  - `accountant` → `/comptabilite` « Comptabilité » ;
  - rôle sans écran principal → `enabled: false` (Req. 8.11).
- **Indéterminé** (`roles` vide / non reconnu) : configuration par défaut complète + `resolution:
  'indeterminate'` (la présentation affiche un indicateur — Req. 11.4).

#### `domain/search.ts` — validation de requête

```typescript
/** Résultat de validation d'une requête de Barre_Recherche (Req. 2.3, 2.4). */
export type SearchValidation =
  | { readonly valid: true; readonly query: string }   // requête nettoyée (≥ 1 car. après trim)
  | { readonly valid: false };                          // vide/espaces ⇒ ne pas router (Req. 2.4)

/** Valide et normalise une requête : trim, longueur ≥ 1. Pure. */
export function validateSearchQuery(raw: string): SearchValidation;
```

#### `domain/notification.ts` — file de Snackbar_Contextuelle

```typescript
/** Longueur maximale du message affiché (Req. 6.1). */
export const SNACKBAR_MAX_MESSAGE_LENGTH = 120;

/** Délai d'auto-masquage si aucune action (Req. 6.5). */
export const SNACKBAR_AUTO_DISMISS_MS = 10_000;

export type NotificationKind = 'overdue_debt' | 'pending_transfer';

/** Notification_Urgente à présenter. `messageFr` est tronqué/validé à l'enfilage. */
export interface UrgentNotification {
  readonly id: string;
  readonly kind: NotificationKind;
  readonly messageFr: string;        // ≤ 120 caractères garanti après normalisation
  readonly processed: boolean;       // état conservé si auto-masquée sans action (Req. 6.5)
}

/** État pur de la file : la tête est la notification affichée (Req. 6.6, séquentiel). */
export interface NotificationQueue {
  readonly visible: UrgentNotification | null;
  readonly pending: readonly UrgentNotification[];
}

export function emptyQueue(): NotificationQueue;
/** Enfile une notification (message tronqué à 120 car.). Affiche immédiatement si rien n'est visible. */
export function enqueue(q: NotificationQueue, n: UrgentNotification): NotificationQueue;
/** Action « traiter » : marque traitée, masque, et présente la suivante (Req. 6.2, 6.4, 6.6). */
export function resolveVisible(q: NotificationQueue): NotificationQueue;
/** Action « ignorer » ou auto-masquage : masque sans marquer traitée, présente la suivante (Req. 6.5). */
export function dismissVisible(q: NotificationQueue, markProcessed: boolean): NotificationQueue;
```

#### `domain/bottom-sheet.ts` — résolution du point d'ancrage

```typescript
/** Points d'ancrage du Tiroir_Inferieur (fractions de hauteur d'écran). */
export type SnapPoint = 'minimized' | 'expanded';

/** Seuil de bascule au glissement (Req. 7.2, 7.3). */
export const SNAP_THRESHOLD_FRACTION = 0.25;

/** Bornes d'ancrage (Req. 7.2, 7.3). */
export const MINIMIZED_RANGE = { min: 0.08, max: 0.15 } as const;
export const EXPANDED_MIN_FRACTION = 0.80 as const;

/** Cible_Tactile minimale de la poignée de glissement (Req. 7.4) : ≥ 48 dp × 48 dp. */
export const DRAG_HANDLE_MIN_DP = 48 as const;

/**
 * Décide le point d'ancrage cible après un glissement (Req. 7.2, 7.3).
 * @param current point courant
 * @param dragFraction déplacement signé en fraction de hauteur d'écran (+ vers le haut)
 * Pure : |dragFraction| ≥ 0.25 bascule, sinon reste sur `current`.
 */
export function resolveSnapPoint(current: SnapPoint, dragFraction: number): SnapPoint;
```

#### `domain/money.ts` (modifié) — formatage & arithmétique OHADA

> **Montants OHADA non signés** : tout montant est un entier en unités mineures **≥ 0**
> (`amountMinor` dans la plage `0..999 999 999 999`). Le **signe n'est jamais porté par la valeur** :
> le sens d'une opération (remboursement, correction, débit/crédit, entrée/sortie) est porté par un
> **indicateur de type distinct** (`MoneyDirection`), pas par un montant négatif (Req. 15.1-15.3).

```typescript
/** Plage représentable des montants en unités mineures, NON signée (Req. 15.1). */
export const AMOUNT_MINOR_MIN = 0;
export const AMOUNT_MINOR_MAX = 999_999_999_999;

/** Sens d'une opération monétaire, porté séparément du montant (jamais via le signe — Req. 15.3). */
export type MoneyDirection = 'DEBIT' | 'CREDIT' | 'IN' | 'OUT';

/** Formate un entier NON signé (≥ 0) en unités mineures en chaîne d'affichage, en préservant la valeur entière (Req. 15.2). */
export function formatAmountMinor(amountMinor: number, currency: string): string;
/** Soustraction même devise, résultat entier non signé (≥ 0, borné). @throws si devises différentes ou résultat < 0 (Req. 15.3). */
export function subMoney(a: Money, b: Money): Money;
/** Multiplication par une quantité entière ≥ 0, résultat entier non signé sans arrondi (Req. 15.3). */
export function mulMoney(a: Money, qty: number): Money;
```
(`isValidAmount`, `addMoney`, `Money` existent déjà ; `isValidAmount` n'accepte que des entiers ≥ 0
dans `0..999 999 999 999`.)

### Couche présentation — stores Zustand

```typescript
// shell-store.ts : configuration dérivée + contexte d'adaptation.
interface ShellStoreState {
  readonly config: ShellConfig | null;
  readonly recompute: (input: ShellConfigInput) => void;  // appelle deriveShellConfig (Req. 11.1, 11.2)
}

// snackbar-store.ts : enveloppe la file pure + gère les timers d'auto-masquage (Req. 6.5).
interface SnackbarStoreState {
  readonly queue: NotificationQueue;
  readonly push: (n: UrgentNotification) => void;
  readonly treat: () => void;     // « traiter »
  readonly ignore: () => void;    // « ignorer »
  // timer interne 10 s → dismissVisible(markProcessed=false)
}

// bottom-sheet-store.ts : index d'ancrage + données contextuelles + état d'écoute micro.
interface BottomSheetStoreState {
  readonly snap: SnapPoint;
  readonly context: { kind: 'cart' | 'product' | 'transcription' | 'none'; data?: unknown };
  readonly micListening: boolean;
  readonly elevateForMic: () => void;   // → 'expanded' (Req. 7.6, 9.3)
  readonly setSnap: (s: SnapPoint) => void;
}

// sync-status-store.ts : reflet non bloquant du SyncEngine.status() (Req. 13.6).
type SyncIndicator = 'synced' | 'syncing' | 'pending';
interface SyncStatusStoreState { readonly status: SyncIndicator; readonly refresh: () => void; }
```

### Couche présentation — composants & contrats d'injection

Tous les composants dérivent leurs styles de `theme` (tokens), exposent des `accessibilityLabel` FR
non vides (Req. 12.5) et des Cibles_Tactiles via `touchTargetStyle`/`micTouchTargetStyle` (Req. 12.3).
Les services d'I/O sont **injectés** (props ou hook de contexte), jamais instanciés en dur.

| Composant | Rôle | Délègue à |
|-----------|------|-----------|
| `MapsShell` | Monte **en permanence** les 6 régions (emplacement réservé, pas de CLS ; région inactive montée avec hauteur=0/opacité=0 — Req. 1.2), calcule la config, applique le z-order (Snackbar > Tiroir — Req. 1.4) | `useShellStore`, `useSessionStore` |
| `Header` / `SearchBar` | Champ centré « Votre recherche », route la requête validée | `validateSearchQuery`, `SemanticQueryClient` (Req. 2.3) |
| `UserAvatar` / `StoreSelector` | Avatar adaptatif ; ouvre Selecteur_Magasin ou profil | `resolveAvatarAction`, `ActiveStoreService` (Req. 3) |
| `ChipsList` | Liste horizontale scrollable, état sélectionné, reset au changement de rôle (Req. 4) | `chipsForRole` |
| `WhatsAppFab` | FAB vert ancré bas-droite, partage reçu/lien | `InvoiceSharingService` / `WhatsAppProvider` (Req. 5) |
| `ContextualSnackbar` | Bannière au-dessus du tiroir, actions « traiter »/« ignorer » | `useSnackbarStore` (Req. 6) |
| `BottomSheet` | `@gorhom/bottom-sheet`, ancrages min/étendu, poignée ≥ 48 dp × 48 dp | `useBottomSheetStore`, `resolveSnapPoint` (Req. 7) |
| `NavBar` | 3 boutons : Rôle / Micro / Plus | — |
| `RoleButton` | Navigue vers l'écran principal du rôle (no-op si déjà actif — Req. 8.6) | Expo Router, `roleButtonTargetForRole` |
| `MicButton` (réutilisé) | Action IA centrale ≥ 96 dp, indicateur d'écoute | `VoiceGatekeeper`, `useBottomSheetStore` (Req. 9) |
| `MorePlusMenu` | Entrées admin/employés/abonnements filtrées RBAC + gating | `rbac.ts`, `gating.ts`, `deriveDashboard` (Req. 10) |
| `SyncStatusIndicator` | États synchronisé/en cours/en attente, non bloquant | `useSyncStatusStore` (Req. 13.6) |

## Data Models

### Identité des régions (`presentation/shell/region-ids.ts`)

```typescript
/** Les six Region de la Coquille_Maps, identifiées de façon unique (Req. 16.4, 16.5). */
export const SHELL_REGIONS = [
  'header', 'chips', 'whatsapp_fab', 'snackbar', 'bottom_sheet', 'nav_bar',
] as const;
export type ShellRegionId = (typeof SHELL_REGIONS)[number];

/** testID stable + libellé d'accessibilité FR par région. */
export const REGION_META: Readonly<Record<ShellRegionId, { testID: string; accessibilityLabelFr: string }>>;
```

### Z-order des régions (Req. 1.4)

| Région | zIndex (relatif) |
|--------|------------------|
| Tiroir_Inferieur | 30 |
| Snackbar_Contextuelle | 40 (strictement > tiroir) |
| Bouton_WhatsApp | 20 |
| Barre_Navigation | 10 |
| En_Tete / Liste_Chips | 10 (ancrées haut) |

### Modèle de configuration adaptative

Voir `ShellConfig`, `AvatarAction`, `ChipDescriptor`, `RoleButtonTarget`, `RoleResolution` (ci-dessus).
La table de correspondance rôle → config est **fermée et data-driven** (constante interne à `shell.ts`),
**testée pour exhaustivité sur les 7 rôles** (`owner`, `cashier`, `manager`, `super_admin`, `sales_rep`,
`stock_keeper`, `accountant`) avec leurs destinations de Bouton_Role et leurs chips décidés :
`owner` → Dashboard consolidé ; `cashier` → POS/Caisse ; `manager` → Caisse + Stock ;
`super_admin` → monitoring (aucune finance) ; `sales_rep` → POS ; `stock_keeper` → Stock ;
`accountant` → Comptabilité.

### Modèles consommés (définis ailleurs, référencés)

| Modèle | Source | Usage dans la coquille |
|--------|--------|------------------------|
| `TenantContext` | `data/repository.ts` | Contexte d'isolation injecté aux services |
| `Role`, `isAuthorized`, `rolesForActiveStore` | `domain/rbac.ts` | Adaptation + Menu_Plus |
| `Tier`, `gateFeature`, `isFeatureAllowed` | `domain/gating.ts` | Entrées verrouillées du Menu_Plus (Req. 10.3) |
| `Money`, `isValidAmount` | `domain/money.ts` | Montants OHADA (Req. 15) |
| `ShareInvoiceOutcome` | `data/whatsapp-provider.ts` | Résultat de partage FAB (Req. 5.6) |
| `RagResult` | `data/semantic-query-client.ts` | Résultats de recherche |
| `SyncStatus` | `data/sync-queue.ts` | Indicateur de synchronisation |

## Correctness Properties

*Une propriété est une caractéristique ou un comportement qui doit être vrai pour toutes les
exécutions valides du système — une formulation formelle de ce que le système doit faire. Les
propriétés font le pont entre les spécifications lisibles par l'humain et des garanties de
correction vérifiables par la machine.*

La coquille est majoritairement présentationnelle, mais elle s'appuie sur un noyau de **fonctions
de domaine pures** (configuration adaptative, validation de recherche, file de notifications,
ancrage du tiroir, montants OHADA, filtrage RBAC/gating). Ces fonctions sont l'objet des propriétés
ci-dessous. Les critères relevant de la mise en page statique, de la performance (60 fps, budgets de
latence), du câblage de dépendance ou des comportements déjà délégués aux abstractions existantes
sont couverts par des tests d'exemple, de snapshot, d'intégration ou de smoke (voir Testing Strategy).

### Property 1: Décision d'action de l'avatar

*Pour tout* ensemble de rôles et tout nombre de magasins accessibles, `resolveAvatarAction` renvoie
`store_selector` **si et seulement si** les rôles confèrent le Role_Patron **et** le nombre de
magasins accessibles est ≥ 2 ; renvoie `profile` avec un message non nul lorsque le nombre de
magasins accessibles est 0 ; renvoie `profile` dans tous les autres cas (y compris un seul magasin).

**Validates: Requirements 3.1, 3.2, 3.5, 3.8**

### Property 2: Validation de requête de recherche

*Pour toute* chaîne saisie, `validateSearchQuery` renvoie `valid:true` avec la requête nettoyée
**si et seulement si** la chaîne contient au moins un caractère non blanc ; toute chaîne vide ou
composée uniquement d'espaces renvoie `valid:false` (et la coquille ne transmet alors rien au
Routeur_Semantique tout en conservant le texte saisi).

**Validates: Requirements 2.3, 2.4**

### Property 3: Chips déterminés par le rôle

*Pour tout* Role_Connecte reconnu parmi les sept rôles, `chipsForRole` renvoie au plus 10 Chip dont le
`kind` correspond au métier du rôle (catégories pour Commercial/Vendeur et Caissier, alertes/transferts
pour Magasinier, périodes pour Comptable, « Alertes stock »/« Dépenses »/« Crédits en retard » pour le
Patron, « Alertes stock »/« Achat local » pour le Gestionnaire, monitoring sans finance pour le Super
Admin), et l'ensemble retourné dépend **uniquement** du rôle fourni (aucun résidu d'un rôle précédent),
de sorte qu'un changement de rôle remplace intégralement les chips ; un rôle légitimement sans chip
renvoie une liste vide (Liste_Chips alors masquée, hauteur = 0).

**Validates: Requirements 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.11, 4.12**

### Property 4: Destination du bouton rôle

*Pour tout* Role_Connecte parmi les sept rôles, `roleButtonTargetForRole` renvoie une destination dont
le libellé fait au plus 20 caractères, avec `enabled:true` et la route attendue pour chaque rôle
possédant un écran principal — Commercial/Vendeur → POS (`/pos`), Caissier → POS/Caisse (`/pos`),
Magasinier → Stock (`/stock`), Comptable → Comptabilité (`/comptabilite`), Patron → Dashboard consolidé
(`/tableau-de-bord`), Gestionnaire → Caisse + Stock (`/caisse-stock`), Super Admin → monitoring système
et tenants (`/monitoring`, sans aucune donnée financière) — et `enabled:false` pour tout rôle sans écran
principal défini.

**Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.11**

### Property 5: Complétude et adaptation de la configuration de coquille

*Pour toute* entrée de configuration (rôles déterminés, non reconnus ou absents), `deriveShellConfig`
renvoie en un seul calcul les trois éléments adaptatifs — action d'avatar, liste de chips et destination
du bouton rôle — le résultat étant une fonction pure de la seule entrée (aucun résidu d'un calcul
précédent). L'action d'avatar et la destination du bouton rôle ne sont jamais vides ; en revanche, la
garantie « aucune Region vide » **ne s'applique pas à la Liste_Chips** : pour un rôle légitimement sans
chip, la liste de chips peut être vide (Liste_Chips alors masquée, hauteur = 0 — Req. 4.12 qui outrepasse
11.3). Lorsque le rôle ne peut être déterminé, la configuration par défaut est appliquée et `resolution`
vaut `indeterminate`.

**Validates: Requirements 11.1, 11.2, 11.3, 11.4**

### Property 6: Longueur du message de Snackbar

*Pour toute* Notification_Urgente enfilée, le message normalisé présenté par la file fait au plus
120 caractères et reste une chaîne FR non vide.

**Validates: Requirements 6.1**

### Property 7: Séquencement et préservation d'état de la file de Snackbar

*Pour toute* séquence d'opérations sur la file de notifications, au plus une notification est visible
à la fois et une notification en attente ne devient visible qu'après le masquage de la précédente ;
un masquage par « ignorer » ou par auto-expiration conserve la notification comme non traitée, tandis
qu'un masquage par « traiter » la marque traitée.

**Validates: Requirements 6.5, 6.6**

### Property 8: Résolution du point d'ancrage du tiroir

*Pour tout* point d'ancrage courant et tout déplacement de glissement, `resolveSnapPoint` bascule vers
l'ancrage étendu lorsque le glissement vers le haut dépasse 25 % de la hauteur d'écran et vers
l'ancrage minimisé lorsque le glissement vers le bas dépasse 25 %, et conserve le point d'ancrage
courant lorsque l'amplitude du glissement est inférieure ou égale à 25 %.

**Validates: Requirements 7.2, 7.3**

### Property 9: Menu_Plus filtré par RBAC et gating

*Pour tout* Role_Connecte et tout Plan_Abonnement, l'ensemble des entrées actives du Menu_Plus est
exactement l'ensemble des entrées autorisées par le RBAC pour ce rôle ; toute entrée conditionnée par
un palier supérieur au palier courant est présentée à l'état verrouillé ; et la sélection d'une entrée
verrouillée ne modifie jamais le Plan_Abonnement.

**Validates: Requirements 10.2, 10.3, 10.5**

### Property 10: Validité des montants OHADA

*Pour toute* valeur fournie comme montant, `isValidAmount` renvoie vrai **si et seulement si** la
valeur est un entier **non signé** compris dans la plage représentable (0 à 999 999 999 999 unités
mineures) ; toute valeur fractionnaire, négative, non numérique ou hors plage est rejetée, l'état
précédent restant inchangé. Le sens d'une opération (remboursement, correction, débit/crédit) n'est
jamais porté par le signe du montant mais par un indicateur de type distinct (`MoneyDirection`).

**Validates: Requirements 15.1, 15.4**

### Property 11: Le formatage des montants préserve la valeur

*Pour tout* montant entier **non signé** valide en unités mineures, `formatAmountMinor` produit une
chaîne d'affichage à partir de laquelle la valeur entière source (≥ 0) est récupérable à l'identique,
sans recourir à un type à virgule flottante.

**Validates: Requirements 15.2**

### Property 12: Arithmétique entière fermée des montants

*Pour tous* montants valides de même devise et toute quantité entière ≥ 0, l'addition, la soustraction
et la multiplication produisent un montant dont la valeur en unités mineures est un entier **non signé**
(≥ 0, dans la plage représentable), sans perte ni arrondi implicite ; aucune opération ne produit de
montant négatif (le sens débit/crédit ou entrée/sortie reste porté par l'indicateur `MoneyDirection`,
jamais par le signe), une soustraction qui passerait sous zéro étant signalée plutôt que stockée comme
valeur négative.

**Validates: Requirements 15.3**

### Property 13: Conformité des éléments interactifs (cible tactile + libellé)

*Pour tout* élément interactif de la Coquille_Maps, sa Cible_Tactile mesure au moins 48 dp × 48 dp
(au moins 96 dp × 96 dp pour le Bouton_Micro) et il expose un libellé d'accessibilité en français non
vide.

**Validates: Requirements 12.3, 12.5**

### Property 14: Ensemble de régions par rôle

*Pour tout* Role_Connecte, les **six** Region de la Coquille_Maps sont **montées en permanence** (aucune
n'est démontée selon le rôle) ; l'ensemble des Region **actives** (hauteur et opacité non nulles) rendues
est exactement l'ensemble des Region autorisées et pertinentes pour ce rôle, tandis que toute Region
inactive reste montée avec hauteur = 0 et opacité = 0 — aucune Region non autorisée n'est activée et
aucune Region autorisée n'est manquante.

**Validates: Requirements 1.2, 16.5**

## Error Handling

La coquille applique une stratégie d'erreur **non bloquante et préservatrice d'état**, cohérente avec
l'offline-first : une défaillance n'efface jamais une donnée saisie ni ne fait apparaître de message
« connexion requise ».

| Situation | Détection | Réponse | Exigence |
|-----------|-----------|---------|----------|
| Requête de recherche vide/espaces | `validateSearchQuery` → `valid:false` | Ne pas router ; conserver le texte saisi | 2.4 |
| `SemanticQueryClient` indisponible/expire | `SemanticQueryError` (existant) | Message FR, requête conservée pour réessai sans ressaisie | 2.6 |
| Aucun magasin accessible | `resolveAvatarAction` count = 0 | Ouvrir le profil + message FR « aucun magasin accessible » | 3.8 |
| Magasin_Actif mémorisé encore accessible (redémarrage) | `ActiveStoreService` au démarrage | Restaurer le dernier Magasin_Actif comme contexte courant | 3.6 |
| Magasin_Actif mémorisé devenu inaccessible (redémarrage) | `ActiveStoreService` (RBAC) au démarrage | Basculer automatiquement sur le premier magasin accessible ; recalculer `deriveShellConfig` | 3.9 |
| Aucun magasin accessible au redémarrage | `ActiveStoreService` au démarrage | Rediriger vers l'onboarding de création de magasin, sans laisser la coquille dans un état vide | 3.10 |
| Partage WhatsApp échoue / provider indisponible | `ShareInvoiceOutcome.shared = false` (existant) | Indication d'erreur FR ; reçu/lien conservé sans perte ; contexte préservé | 5.6 |
| Aucune donnée contextuelle au glissement | État `context.kind = 'none'` | Message FR « aucune donnée contextuelle » ; tiroir reste minimisé | 7.7 |
| Rôle sans écran principal | `roleButtonTargetForRole` → `enabled:false` | Bouton rôle désactivé, non actionnable | 8.7 |
| Permission micro refusée | Rejet de la demande de permission | Demander la permission ; indication d'erreur FR ; ne pas élever le tiroir ni écouter | 9.8 |
| Entrée Menu_Plus verrouillée par le palier | `gateFeature` → `allowed:false` | Présenter l'invite de mise à niveau ; empêcher l'accès ; aucune mutation du palier | 10.3, 10.5 |
| Aucune entrée autorisée pour le rôle | Menu_Plus vide après filtrage RBAC | État vide FR « aucune entrée disponible » | 10.7 |
| Rôle indéterminé | `deriveShellConfig` → `resolution:'indeterminate'` | Config par défaut + indicateur « rôle indéterminé », sans blocage | 11.4 |
| Échec d'enfilage dans File_Sync | Exception de la couche data (existant) | Conserver l'état local antérieur ; indication d'échec non bloquante ; aucun message connexion | 13.5 |
| Montant invalide en entrée | `isValidAmount` → faux | Rejeter ; conserver la valeur précédente ; indication d'erreur FR précisant la cause | 15.4 |
| Chute de cadence < 58 fps | Mesure de cadence (couche UI) | Basculer en animations réduites en préservant l'état (position du tiroir, région active) | 14.4 |
| Token de design absent | `resolveToken` (existant) | Repli sur la valeur par défaut + journalisation, sans crash ni blocage | 12.6 |

Principes transverses :
- **Aucune exception non capturée ne traverse une région** : les composants encapsulent les
  défaillances des services injectés et affichent une indication FR non bloquante.
- **Préservation d'état systématique** : toute erreur conserve l'état utilisateur antérieur (texte de
  recherche, données contextuelles du tiroir, montant précédent, contexte courant).
- **Jamais de « connexion requise »** : aucune branche d'erreur n'affiche de message de dépendance
  réseau ni d'écran de chargement bloquant (Req. 13.2).

## Testing Strategy

### Approche duale

- **Tests unitaires & d'exemple** : comportements concrets, états statiques, cas limites et
  d'erreur, et critères de mise en page (présence/positionnement/z-order des régions).
- **Tests de propriété (PBT)** : propriétés universelles du noyau de domaine pur (14 propriétés
  ci-dessus), exécutées sur de nombreuses entrées générées.

PBT **s'applique** ici parce que la coquille délègue sa logique décisionnelle à des fonctions de
domaine pures (configuration adaptative, validation, file, ancrage, montants, filtrage RBAC/gating),
qui ont un comportement entrée→sortie clair et un espace d'entrée large. PBT **ne s'applique pas** au
rendu/mise en page (tests de présentation/snapshot), à la performance et aux gestes 60 fps (tests
d'intégration sur device profile), ni au câblage de dépendance (smoke).

### Outils

- **Jest** (`jest-expo` + projet `node`) : runner existant ; tests purs en `*.node.test.ts`, tests
  de composants en `*.test.tsx` via `@testing-library/react-native`.
- **fast-check** (déjà installé, v4) : bibliothèque de tests de propriété. **Ne pas** réimplémenter de
  PBT à la main.
- Le Tiroir_Inferieur (`@gorhom/bottom-sheet`) est testé via ses mocks de gestes ; la logique
  d'ancrage est isolée dans `resolveSnapPoint` (pur) pour un test de propriété sans rendu.

### Configuration des tests de propriété

- **Minimum 100 itérations** par test de propriété (`fc.assert(..., { numRuns: 100 })` au minimum).
- Chaque test de propriété référence sa propriété de conception via une étiquette de commentaire :
  **Feature: mobile-maps-shell-ui, Property {numéro}: {texte de la propriété}**.
- **Une seule** propriété par test de propriété.

### Correspondance propriété → fichier de test

| Propriété | Module sous test | Fichier de test |
|-----------|------------------|-----------------|
| 1 Action de l'avatar | `domain/shell.ts` | `domain/shell.node.test.ts` |
| 2 Validation de recherche | `domain/search.ts` | `domain/search.node.test.ts` |
| 3 Chips par rôle | `domain/shell.ts` | `domain/shell.node.test.ts` |
| 4 Destination bouton rôle | `domain/shell.ts` | `domain/shell.node.test.ts` |
| 5 Complétude/adaptation config | `domain/shell.ts` | `domain/shell.node.test.ts` |
| 6 Longueur message Snackbar | `domain/notification.ts` | `domain/notification.node.test.ts` |
| 7 File de Snackbar | `domain/notification.ts` | `domain/notification.node.test.ts` |
| 8 Ancrage du tiroir | `domain/bottom-sheet.ts` | `domain/bottom-sheet.node.test.ts` |
| 9 Menu_Plus RBAC+gating | `domain/dashboard.ts` + `rbac.ts`/`gating.ts` | `domain/shell-menu.node.test.ts` |
| 10 Validité des montants | `domain/money.ts` | `domain/money.property.test.ts` |
| 11 Formatage des montants | `domain/money.ts` | `domain/money.property.test.ts` |
| 12 Arithmétique des montants | `domain/money.ts` | `domain/money.property.test.ts` |
| 13 Conformité éléments interactifs | descripteurs `presentation/shell/*` | `presentation/shell/shell-a11y.node.test.ts` |
| 14 Ensemble de régions par rôle | `presentation/shell/region-ids.ts` + config | `presentation/shell/shell-regions.node.test.ts` |

### Tests d'exemple / d'intégration / de smoke (non-PBT)

- **Présentation** (`*.test.tsx`) : montage **permanent** et simultané des six régions avec emplacement
  réservé (aucun CLS), identité unique de chacune, et région inactive montée avec hauteur=0/opacité=0
  (Req. 1.2, 16.4) ; placeholder « Votre recherche » centré (Req. 2.1) ; absence de sélecteur de source
  (Req. 2.2) ; deux actions « traiter »/« ignorer » (Req. 6.2) ; FAB ancré bas-droite (Req. 5.1) ;
  indicateur de sync à ≥ 3 états (Req. 13.6) ; indicateur d'écoute du micro (Req. 9.5).
- **Z-order & layout** : z-index Snackbar > Tiroir (Req. 1.4) ; absence de chevauchement des régions
  ancrées (Req. 1.5).
- **Contraste & tokens** : réutilisation de `findContrastViolations` et `palette-membership` existants
  (Req. 6.7, 12.1, 12.2, 12.6).
- **Cas limites** : aucun chip pour le rôle → masqué sans espace réservé (Req. 4.8) ; glissement sans
  donnée contextuelle (Req. 7.7) ; bouton rôle déjà actif → pas de navigation (Req. 8.6) ; permission
  micro refusée (Req. 9.8) ; Menu_Plus vide (Req. 10.7) ; dégradation < 58 fps (Req. 14.4).
- **Offline (intégration)** : recherche, avatar, FAB et micro restent fonctionnels hors-ligne sans
  message « connexion requise » ; action réseau enfilée dans File_Sync avant retour visuel (Req. 2.6,
  3.7, 5.5, 9.9, 13.1–13.4) — s'appuie sur les tests offline existants de la couche data.
- **Performance (intégration, device profile = Appareil_Reference : Android 10+, 3 Go RAM, 8 cœurs
  ≤ 2,0 GHz)** : transitions du tiroir et inter-régions à cible 60 fps (moyenne ≥ 58 fps, ≤ 1 % d'images
  > 16,7 ms ; repli en animations réduites < 58 fps ou si ≤ 2 Go de RAM), latences ≤ 300 ms / ≤ 500 ms
  / ≤ 100 ms (Req. 1.1, 7.5, 9.2, 9.3, 14.1–14.3). Ces budgets sont vérifiés par mesure, pas par PBT.
- **Smoke** : déclaration de `@gorhom/bottom-sheet` en version épinglée exacte dans
  `apps/mobile/package.json` (Req. 16.3) ; montage du `GestureHandlerRootView` /
  `BottomSheetModalProvider` (Req. 7.1) ; suite de tests complète verte avec code de sortie 0
  (Req. 16.1, 16.2).

### Non-régression (Req. 16)

La restructuration doit laisser **100 % des tests Jest et fast-check existants au vert** (zéro échec,
zéro test nouvellement ignoré) avec un code de sortie 0. La commande de référence est
`npm test` dans `apps/mobile` (mode `--ci`, exécution unique — pas de `--watch`). Sous Windows
PowerShell, enchaîner les commandes avec `;`.
