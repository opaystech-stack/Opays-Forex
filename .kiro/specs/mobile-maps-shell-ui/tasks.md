# Implementation Plan: Coquille Maps (Shell UI mobile)

## Overview

Cette implémentation construit la **Coquille_Maps** de l'App_Mobile (React Native via Expo,
TypeScript strict, Clean Architecture `data / domain / presentation`) de façon incrémentale :
d'abord le **noyau de domaine pur** (fonctions de décision testables par PBT), puis les **stores
Zustand d'état UI**, puis les **six régions de présentation**, et enfin le **câblage** dans l'écran
principal `accueil.tsx`. La coquille assemble et délègue à des abstractions existantes
(`VoiceGatekeeper`, `SemanticQueryClient`, `InvoiceSharingService`, `ActiveStoreService`,
`SyncEngine`, `RbacGuard`/`gating`) sans ré-implémenter le métier.

Langage d'implémentation : **TypeScript** (la conception utilise TypeScript concret).
Tests : **Jest** (`jest-expo`, projets `node` et `jsdom`) + **fast-check v4** (déjà installés).
Les tests de propriété matérialisent les 14 propriétés de correction de la conception.
Sous Windows PowerShell, enchaîner les commandes avec `;` (jamais `&&`).

## Tasks

- [x] 1. Fondations : dépendance native et identité des régions
  - [x] 1.1 Ajouter `@gorhom/bottom-sheet` (version épinglée) et monter les providers racine
    - Déclarer `@gorhom/bottom-sheet` dans `apps/mobile/package.json` avec une version **épinglée exacte** (`MAJEUR.MINEUR.CORRECTIF`, sans `^`/`~`/plage)
    - Monter `GestureHandlerRootView` + `BottomSheetModalProvider` dans `apps/mobile/app/_layout.tsx`
    - Vérifier que les pairs `react-native-gesture-handler` / `react-native-reanimated` sont disponibles (déjà présents)
    - _Requirements: 7.1, 16.3_

  - [x] 1.2 Créer l'identité stable des six régions
    - Créer `apps/mobile/src/presentation/shell/region-ids.ts` : constante `SHELL_REGIONS` (6 ids), type `ShellRegionId`, `REGION_META` (`testID` + `accessibilityLabelFr` non vide par région)
    - _Requirements: 16.4, 16.5, 12.5_

- [x] 2. Domaine : montants OHADA (extension de `money.ts`)
  - [x] 2.1 Étendre `domain/money.ts` avec formatage et arithmétique entière (montants NON signés)
    - Ajouter `formatAmountMinor(amountMinor, currency)` préservant la valeur entière source **non signée** (≥ 0, aucun flottant)
    - Ajouter `subMoney(a, b)` (même devise, **lève si devises différentes OU si le résultat passerait sous zéro**) et `mulMoney(a, qty)` (quantité entière ≥ 0, sans arrondi)
    - Ajouter le type/indicateur `MoneyDirection` (`'DEBIT' | 'CREDIT' | 'IN' | 'OUT'`) pour porter le sens d'une opération, **jamais le signe** du montant
    - Réutiliser `isValidAmount`, `addMoney`, `Money` existants ; plage représentable **non signée** 0..999 999 999 999 unités mineures (≥ 0)
    - _Requirements: 15.1, 15.2, 15.3_

  - [x]* 2.2 Écrire le test de propriété de validité des montants
    - **Property 10: Validité des montants OHADA**
    - Fichier : `apps/mobile/src/domain/money.property.test.ts` (existant, ajouter le cas)
    - fast-check ≥ 100 itérations ; étiquette **Feature: mobile-maps-shell-ui, Property 10**
    - **Validates: Requirements 15.1, 15.4**

  - [x]* 2.3 Écrire le test de propriété de préservation par le formatage
    - **Property 11: Le formatage des montants préserve la valeur**
    - Fichier : `apps/mobile/src/domain/money.property.test.ts`
    - fast-check ≥ 100 itérations ; étiquette **Feature: mobile-maps-shell-ui, Property 11**
    - **Validates: Requirements 15.2**

  - [x]* 2.4 Écrire le test de propriété d'arithmétique entière fermée
    - **Property 12: Arithmétique entière fermée des montants**
    - Fichier : `apps/mobile/src/domain/money.property.test.ts`
    - fast-check ≥ 100 itérations ; étiquette **Feature: mobile-maps-shell-ui, Property 12**
    - **Validates: Requirements 15.3**

- [x] 3. Domaine : configuration adaptative de la coquille
  - [x] 3.1 Implémenter `domain/shell.ts` (fonctions pures)
    - Créer `apps/mobile/src/domain/shell.ts` : types (`RoleButtonTarget`, `AvatarAction`, `ChipDescriptor`, `RoleResolution`, `ShellConfig`, `ShellConfigInput`) + table rôle→config interne fermée, **exhaustive sur les 7 rôles** (`owner`, `cashier`, `manager`, `super_admin`, `sales_rep`, `stock_keeper`, `accountant`)
    - Implémenter `resolveAvatarAction` (réutilise `isRolePatron` de `multi-store.ts`), `chipsForRole` (0..10 chips ; **peut renvoyer une liste vide** ⇒ Liste_Chips masquée), `roleButtonTargetForRole` (libellé ≤ 20 car., `enabled:false` si pas d'écran), et `deriveShellConfig` (sortie unique, `resolution`)
    - Couvrir les 7 destinations de Bouton_Role : `owner`→Dashboard `/tableau-de-bord`, `cashier`→`/pos`, `manager`→`/caisse-stock`, `super_admin`→`/monitoring` (sans finance), `sales_rep`→`/pos`, `stock_keeper`→`/stock`, `accountant`→`/comptabilite`
    - Couvrir les chips par rôle : `owner`→« Alertes stock »/« Dépenses »/« Crédits en retard » ; `cashier`→catégories de vente ; `manager`→« Alertes stock »/« Achat local » ; `super_admin`→monitoring (sans finance) ; `sales_rep`→catégories produit ; `stock_keeper`→alertes stock + transferts ; `accountant`→périodes temporelles
    - _Requirements: 3.1, 3.2, 3.5, 3.8, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.11, 11.1, 11.2, 11.3, 11.4_

  - [x]* 3.2 Écrire le test de propriété de l'action d'avatar
    - **Property 1: Décision d'action de l'avatar**
    - Fichier : `apps/mobile/src/domain/shell.node.test.ts`
    - fast-check ≥ 100 itérations ; étiquette **Feature: mobile-maps-shell-ui, Property 1**
    - **Validates: Requirements 3.1, 3.2, 3.5, 3.8**

  - [x]* 3.3 Écrire le test de propriété des chips par rôle
    - **Property 3: Chips déterminés par le rôle**
    - Fichier : `apps/mobile/src/domain/shell.node.test.ts`
    - fast-check ≥ 100 itérations ; étiquette **Feature: mobile-maps-shell-ui, Property 3**
    - **Validates: Requirements 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.11, 4.12**

  - [x]* 3.4 Écrire le test de propriété de la destination du bouton rôle
    - **Property 4: Destination du bouton rôle**
    - Fichier : `apps/mobile/src/domain/shell.node.test.ts`
    - fast-check ≥ 100 itérations ; étiquette **Feature: mobile-maps-shell-ui, Property 4**
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.11**

  - [x]* 3.5 Écrire le test de propriété de complétude/adaptation de la config
    - **Property 5: Complétude et adaptation de la configuration de coquille**
    - Fichier : `apps/mobile/src/domain/shell.node.test.ts`
    - fast-check ≥ 100 itérations ; étiquette **Feature: mobile-maps-shell-ui, Property 5**
    - **Validates: Requirements 11.1, 11.2, 11.3, 11.4**

- [x] 4. Domaine : validation de requête de recherche
  - [x] 4.1 Implémenter `domain/search.ts`
    - Créer `apps/mobile/src/domain/search.ts` : type `SearchValidation` + `validateSearchQuery(raw)` (trim, longueur ≥ 1, pure)
    - _Requirements: 2.3, 2.4_

  - [x]* 4.2 Écrire le test de propriété de validation de recherche
    - **Property 2: Validation de requête de recherche**
    - Fichier : `apps/mobile/src/domain/search.node.test.ts`
    - fast-check ≥ 100 itérations ; étiquette **Feature: mobile-maps-shell-ui, Property 2**
    - **Validates: Requirements 2.3, 2.4**

- [x] 5. Domaine : file de la Snackbar_Contextuelle
  - [x] 5.1 Implémenter `domain/notification.ts` (file pure)
    - Créer `apps/mobile/src/domain/notification.ts` : constantes (`SNACKBAR_MAX_MESSAGE_LENGTH=120`, `SNACKBAR_AUTO_DISMISS_MS=10000`), types (`NotificationKind`, `UrgentNotification`, `NotificationQueue`)
    - Implémenter `emptyQueue`, `enqueue` (troncature à 120 car., affichage immédiat si rien de visible), `resolveVisible` (« traiter »), `dismissVisible` (« ignorer »/auto, `markProcessed`)
    - _Requirements: 6.1, 6.2, 6.4, 6.5, 6.6_

  - [x]* 5.2 Écrire le test de propriété de longueur du message
    - **Property 6: Longueur du message de Snackbar**
    - Fichier : `apps/mobile/src/domain/notification.node.test.ts`
    - fast-check ≥ 100 itérations ; étiquette **Feature: mobile-maps-shell-ui, Property 6**
    - **Validates: Requirements 6.1**

  - [x]* 5.3 Écrire le test de propriété de séquencement de la file
    - **Property 7: Séquencement et préservation d'état de la file de Snackbar**
    - Fichier : `apps/mobile/src/domain/notification.node.test.ts`
    - fast-check ≥ 100 itérations ; étiquette **Feature: mobile-maps-shell-ui, Property 7**
    - **Validates: Requirements 6.5, 6.6**

- [x] 6. Domaine : résolution du point d'ancrage du tiroir
  - [x] 6.1 Implémenter `domain/bottom-sheet.ts`
    - Créer `apps/mobile/src/domain/bottom-sheet.ts` : type `SnapPoint`, constantes (`SNAP_THRESHOLD_FRACTION=0.25`, `MINIMIZED_RANGE`, `EXPANDED_MIN_FRACTION`), `resolveSnapPoint(current, dragFraction)` (pure)
    - _Requirements: 7.2, 7.3_

  - [x]* 6.2 Écrire le test de propriété d'ancrage du tiroir
    - **Property 8: Résolution du point d'ancrage du tiroir**
    - Fichier : `apps/mobile/src/domain/bottom-sheet.node.test.ts`
    - fast-check ≥ 100 itérations ; étiquette **Feature: mobile-maps-shell-ui, Property 8**
    - **Validates: Requirements 7.2, 7.3**

- [x] 7. Domaine : filtrage du Menu_Plus (RBAC + gating)
  - [x] 7.1 Implémenter la sélection d'entrées du Menu_Plus
    - Créer `apps/mobile/src/domain/shell-menu.ts` : fonction pure combinant `rbac.ts` (entrées autorisées par rôle), `gating.ts` (`gateFeature` → état verrouillé selon `Tier`) et `deriveDashboard` pour produire la liste d'entrées admin/employés/abonnements (actives / verrouillées / masquées) ; la sélection d'une entrée verrouillée ne mute jamais le palier
    - _Requirements: 10.2, 10.3, 10.5, 10.7_

  - [x]* 7.2 Écrire le test de propriété du Menu_Plus filtré
    - **Property 9: Menu_Plus filtré par RBAC et gating**
    - Fichier : `apps/mobile/src/domain/shell-menu.node.test.ts`
    - fast-check ≥ 100 itérations ; étiquette **Feature: mobile-maps-shell-ui, Property 9**
    - **Validates: Requirements 10.2, 10.3, 10.5**

- [x] 8. Checkpoint domaine — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Présentation : stores Zustand d'état UI
  - [x] 9.1 Implémenter `shell-store.ts`
    - Créer `apps/mobile/src/presentation/stores/shell-store.ts` : `config: ShellConfig | null` + `recompute(input)` appelant `deriveShellConfig` (recalcul au changement de rôle/magasin, aucun résidu de rôle précédent)
    - _Requirements: 11.1, 11.2_

  - [x] 9.2 Implémenter `snackbar-store.ts`
    - Créer `apps/mobile/src/presentation/stores/snackbar-store.ts` : enveloppe `NotificationQueue` pure + `push`/`treat`/`ignore` + timer interne 10 s → `dismissVisible(false)`
    - _Requirements: 6.3, 6.5, 6.6_

  - [x] 9.3 Implémenter `bottom-sheet-store.ts`
    - Créer `apps/mobile/src/presentation/stores/bottom-sheet-store.ts` : `snap`, `context` (cart/product/transcription/none), `micListening`, `elevateForMic()` → `expanded`, `setSnap(s)`
    - _Requirements: 7.6, 9.3, 7.7_

  - [x] 9.4 Implémenter `sync-status-store.ts`
    - Créer `apps/mobile/src/presentation/stores/sync-status-store.ts` : `status` (`synced`/`syncing`/`pending`) + `refresh()` reflétant `SyncEngine.status()` de façon non bloquante
    - _Requirements: 13.6_

- [x] 10. Présentation : conteneur de coquille et En_Tete
  - [x] 10.1 Implémenter `MapsShell.tsx` (conteneur des 6 régions + z-order)
    - Créer `apps/mobile/src/presentation/shell/MapsShell.tsx` : **monte en permanence les six régions** (emplacement réservé, pas de saut de mise en page/CLS ; région inactive montée avec **hauteur=0 et opacité=0**), applique le z-order (Snackbar > Tiroir), ancrage En_Tete haut / Liste_Chips sous En_Tete / Barre_Navigation bas sans chevauchement, dérive les styles des `Jetons_Design` (`packages/design-system`), aucune logique métier ni I/O
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 12.6_

  - [x] 10.2 Implémenter `Header.tsx` + `SearchBar.tsx`
    - Créer `apps/mobile/src/presentation/shell/Header.tsx` et `SearchBar.tsx` : champ unique centré « Votre recherche » (±4 dp), sans sélecteur de source ; valide via `validateSearchQuery` puis route vers `SemanticQueryClient` injecté ; cible tactile ≥ 48 dp ; reste utilisable hors-ligne (routage moteur local) sans message « connexion requise »
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

  - [x] 10.3 Implémenter `UserAvatar.tsx` + `StoreSelector.tsx`
    - Créer `apps/mobile/src/presentation/shell/UserAvatar.tsx` et `StoreSelector.tsx` : avatar adaptatif via `resolveAvatarAction` ; ouvre `Selecteur_Magasin` (Patron + ≥ 2 magasins, magasins RBAC uniquement, Magasin_Actif marqué) ou profil ; `ActiveStoreService` injecté pour changer/restaurer le Magasin_Actif ; fonctionne hors-ligne ; message « aucun magasin accessible » si count = 0
    - Comportement de démarrage du Magasin_Actif via `ActiveStoreService` : **restaurer** le dernier Magasin_Actif s'il reste accessible (3.6), **basculer sur le premier magasin disponible** s'il n'est plus accessible (3.9), **rediriger vers l'onboarding** de création de magasin si aucun n'est accessible (3.10)
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10_

- [x] 11. Présentation : Liste_Chips
  - [x] 11.1 Implémenter `ChipsList.tsx`
    - Créer `apps/mobile/src/presentation/shell/ChipsList.tsx` : liste horizontale scrollable depuis `chipsForRole`, état sélectionné visuel, application du filtre ≤ 300 ms, reset défilement au premier Chip au changement de rôle, **masquée (hauteur=0, sans espace réservé) si aucun chip — outrepasse la garantie « ≥ 1 chip »**, cible tactile ≥ 48 dp
    - _Requirements: 4.1, 4.9, 4.10, 4.11, 4.12_

- [x] 12. Présentation : Bouton_WhatsApp
  - [x] 12.1 Implémenter `WhatsAppFab.tsx`
    - Créer `apps/mobile/src/presentation/shell/WhatsAppFab.tsx` : FAB vert ancré bas-droite (marge ≥ 16 dp, position fixe au défilement), partage reçu/lien via `InvoiceSharingService`/`WhatsAppProvider` injecté ; hors-ligne → enfile dans File_Sync + confirmation ; gère l'échec (`shared:false`) sans perte de contexte ni de données ; cible tactile ≥ 48 dp
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7_

- [x] 13. Présentation : Snackbar_Contextuelle
  - [x] 13.1 Implémenter `ContextualSnackbar.tsx`
    - Créer `apps/mobile/src/presentation/shell/ContextualSnackbar.tsx` : bannière au-dessus du tiroir liée à `useSnackbarStore`, message FR ≤ 120 car., exactement deux actions « traiter »/« ignorer », masquage < 300 ms après action, auto-masquage 10 s, autres régions restent interactives, contraste ≥ 4.5:1
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7_

- [x] 14. Présentation : Tiroir_Inferieur
  - [x] 14.1 Implémenter `BottomSheet.tsx` (@gorhom/bottom-sheet)
    - Créer `apps/mobile/src/presentation/shell/BottomSheet.tsx` : ancrages minimisé (8–15 %) / étendu (≥ 80 %) via `resolveSnapPoint` et `useBottomSheetStore`, **poignée de glissement ≥ 48 dp × 48 dp**, transitions ≤ 300 ms, élévation au déclenchement micro, message « aucune donnée contextuelle » si vide
    - Implémenter le repli **animations réduites** lorsque la cadence chute sous la cible (moyenne < 58 fps), en préservant l'état d'affichage (position du tiroir, région active)
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.6, 7.7, 14.4_

- [x] 15. Présentation : Barre_Navigation (Rôle / Micro / Plus)
  - [x] 15.1 Implémenter `NavBar.tsx` + `RoleButton.tsx`
    - Créer `apps/mobile/src/presentation/shell/NavBar.tsx` et `RoleButton.tsx` : barre persistante à 3 boutons ; `RoleButton` navigue via Expo Router selon `roleButtonTargetForRole` (libellé ≤ 20 car. + picto), no-op si écran déjà actif, désactivé si pas d'écran principal ; cible tactile ≥ 48 dp
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 8.11_

  - [x] 15.2 Câbler le `MicButton` central (action IA) dans `NavBar.tsx`
    - Modifier `apps/mobile/src/presentation/shell/NavBar.tsx` pour intégrer le `MicButton` réutilisé : centré, surface visible ≥ 25 % supérieure, cible ≥ 96 dp, déclenche `VoiceGatekeeper` + élève le tiroir de transcription, indicateur d'écoute (apparition/retrait), arrêt de l'écoute au second appui, gestion permission micro refusée, fonctionne hors-ligne, aucune persistance directe
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 14.2_

  - [x] 15.3 Implémenter `MorePlusMenu.tsx`
    - Créer `apps/mobile/src/presentation/shell/MorePlusMenu.tsx` : entrées issues de `shell-menu.ts` (RBAC + gating), entrées verrouillées distinctes + invite de mise à niveau, masquage des non autorisées, ouverture/fermeture < 300 ms, état vide, cible tactile ≥ 48 dp
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7_

  - [x] 15.4 Implémenter `SyncStatusIndicator.tsx`
    - Créer `apps/mobile/src/presentation/shell/SyncStatusIndicator.tsx` : affiche en permanence ≥ 3 états (synchronisé / en cours / en attente) depuis `useSyncStatusStore`, non bloquant
    - _Requirements: 13.6_

- [x] 16. Présentation : conformité a11y et ensemble de régions
  - [x]* 16.1 Écrire le test de propriété de conformité des éléments interactifs
    - **Property 13: Conformité des éléments interactifs (cible tactile + libellé)**
    - Fichier : `apps/mobile/src/presentation/shell/shell-a11y.node.test.ts`
    - fast-check ≥ 100 itérations ; étiquette **Feature: mobile-maps-shell-ui, Property 13**
    - **Validates: Requirements 12.3, 12.5**

  - [x]* 16.2 Écrire le test de propriété de l'ensemble de régions par rôle
    - **Property 14: Ensemble de régions par rôle**
    - Fichier : `apps/mobile/src/presentation/shell/shell-regions.node.test.ts`
    - fast-check ≥ 100 itérations ; étiquette **Feature: mobile-maps-shell-ui, Property 14**
    - **Validates: Requirements 1.2, 16.5**

- [x] 17. Câblage de la coquille dans l'écran principal
  - [x] 17.1 Monter `<MapsShell/>` dans `app/accueil.tsx`
    - Modifier `apps/mobile/app/accueil.tsx` : lire `TenantContext` via `useSessionStore`, résoudre le Magasin_Actif au démarrage via `ActiveStoreService` (**restaurer** si encore accessible — 3.6, **basculer sur le premier magasin disponible** si plus accessible — 3.9, **rediriger vers l'onboarding** si aucun — 3.10), alimenter `useShellStore.recompute`, monter `MapsShell` ; recalcul de la config au changement de Magasin_Actif (Role_Connecte)
    - _Requirements: 1.1, 11.1, 11.2, 3.3, 3.6, 3.9, 3.10_

- [x] 18. Tests de présentation, cas limites, offline et smoke
  - [x]* 18.1 Écrire les tests de présentation des six régions
    - Présence simultanée + identité unique des 6 régions (`*.test.tsx` via `@testing-library/react-native`) ; placeholder « Votre recherche » centré ; absence de sélecteur de source ; z-order Snackbar > Tiroir ; absence de chevauchement des régions ancrées
    - _Requirements: 1.2, 1.4, 1.5, 2.1, 2.2, 16.4, 16.5_

  - [x]* 18.2 Écrire les tests de cas limites et de dégradation
    - Aucun chip → masqué sans espace (4.12) ; glissement sans donnée contextuelle (7.7) ; bouton rôle déjà actif → pas de navigation (8.10) ; permission micro refusée (9.8) ; Menu_Plus vide (10.7) ; rôle indéterminé (11.4) ; bascule animations réduites < 58 fps (14.4) ; contraste/tokens via helpers existants (6.7, 12.1, 12.2, 12.6)
    - _Requirements: 4.12, 6.7, 7.7, 8.10, 9.8, 10.7, 11.4, 12.1, 12.2, 12.6, 14.4_

  - [x]* 18.3 Écrire les tests d'intégration offline-first
    - Recherche / avatar / FAB / micro fonctionnels hors-ligne sans message « connexion requise » ; action réseau enfilée dans File_Sync avant retour visuel ; confirmation locale < 300 ms ; échec d'enfilage préserve l'état antérieur
    - _Requirements: 2.6, 3.7, 5.5, 9.9, 13.1, 13.2, 13.3, 13.4, 13.5_

  - [x]* 18.4 Écrire les tests de smoke d'intégration de dépendance
    - Vérifier `@gorhom/bottom-sheet` épinglé exact dans `apps/mobile/package.json` (16.3) ; montage `GestureHandlerRootView`/`BottomSheetModalProvider` (7.1) ; suite complète verte, code de sortie 0 (16.1, 16.2)
    - _Requirements: 7.1, 16.1, 16.2, 16.3_

- [x] 19. Checkpoint final — non-régression
  - Ensure all tests pass, ask the user if questions arise.
  - Exécuter `npm test` dans `apps/mobile` en mode exécution unique (`--ci`, sans `--watch`) ; 100 % des tests Jest et fast-check existants au vert, code de sortie 0 (Req. 16.1, 16.2). Sous Windows PowerShell, enchaîner les commandes avec `;`.

## Notes

- Les tâches marquées `*` sont optionnelles (tests) et peuvent être ignorées pour un MVP plus rapide ; les tâches d'implémentation cœur ne le sont jamais.
- Chaque tâche référence des exigences spécifiques (clauses granulaires) pour la traçabilité.
- Les tests de propriété (fast-check, ≥ 100 itérations, une propriété par test) matérialisent les 14 propriétés de correction ; chaque test porte l'étiquette **Feature: mobile-maps-shell-ui, Property {n}**.
- Les critères de performance pure (60 fps, budgets de latence des Req. 14.1, 14.3, 1.1, 7.5, 9.2) sont vérifiés par mesure sur device profile et ne constituent pas des tâches d'agent de code ; seul le repli « animations réduites » (14.4) et l'apparition de l'indicateur micro (14.2) sont implémentés et testés ici.
- La coquille reste purement présentationnelle : aucune logique métier ni I/O directe dans les composants ; toute action est déléguée aux abstractions data injectées.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "2.1", "3.1", "4.1", "5.1", "6.1", "7.1"] },
    { "id": 1, "tasks": ["2.2", "3.2", "4.2", "5.2", "6.2", "7.2", "9.1", "9.2", "9.3", "9.4"] },
    { "id": 2, "tasks": ["2.3", "3.3", "5.3", "10.1", "11.1", "12.1", "13.1", "14.1"] },
    { "id": 3, "tasks": ["2.4", "3.4", "10.2", "10.3", "15.1", "15.3", "15.4"] },
    { "id": 4, "tasks": ["3.5", "15.2", "16.1", "16.2"] },
    { "id": 5, "tasks": ["17.1"] },
    { "id": 6, "tasks": ["18.1", "18.2", "18.3", "18.4"] }
  ]
}
```
