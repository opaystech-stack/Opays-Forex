# Implementation Plan: Mobile Code Cleanup

## Overview

Cette Phase_Nettoyage est un **refactoring iso-fonctionnel outillé** de `apps/mobile`, exécuté en
**Lot atomiques** (≤ 10 fichiers, un seul objectif), chacun encadré par deux portes de sécurité :
Typecheck (`npm run typecheck`, code 0) puis Suite_Test (`npm test` = `jest --ci`, **104 suites /
471 passed / 0 failed / 0 skip ajouté / sortie 0**). Chaque Lot validé est commité
(`chore(cleanup): <objectif>`) et devient l'ancre de rollback du Lot suivant.

Le langage est **TypeScript** (projet Expo/React Native existant) ; les tests de propriété utilisent
**fast-check v4** (déjà épinglé `4.8.0`), domaine en `*.node.test.ts`.

Les filets de sécurité (Property 1–3) sont posés **en premier** pour qu'ils échouent immédiatement si
un Lot ultérieur altère un invariant OHADA ou la robustesse du résolveur de tokens. L'ordre des Lots
suit le design : suppression (résidus Spec_Anterieure d'abord) → tokens → typage → erreurs →
dépendances.

Toutes les commandes sont en **Windows PowerShell, exécution unique** (séparateur `;`, jamais `&&`,
jamais `--watch`).

## Tasks

- [x] 1. Établir la base de référence et l'outillage du processus
  - Exécuter `npm run typecheck` puis `npm test` dans `apps/mobile` (PowerShell, run once, séparateur `;`) et consigner l'Etat_Reference_Tests observé : 104 suites, 471 passed, 0 failed, nombre de skip de référence, sortie 0.
  - Créer un commit d'ancrage propre (arbre de travail vierge) servant de point de restauration du premier Lot.
  - Vérifier la disponibilité des outils de détection : `npx ts-prune`, `npx depcheck`, recherche de références (ripgrep/grep) ; documenter la commande exacte de chacun.
  - Si `npm test` est inexploitable (infra, deps manquantes, interruption), suspendre la progression et signaler l'impossibilité de vérifier l'Etat_Reference_Tests sans valider de Lot.
  - _Requirements: 8.1, 8.2, 8.7, 1.5_

- [ ] 2. Poser les filets de sécurité par property-based tests (invariants à préserver)
  - [x]* 2.1 Vérifier/compléter le property test des validateurs OHADA
    - **Property 1: Validateurs OHADA — bornes exactes et distinction préservées**
    - Dans `apps/mobile/src/domain/money.property.test.ts`, garantir un test fast-check (`numRuns: 100`) couvrant entiers, flottants, négatifs, hors plage, `NaN`, `Infinity` ; asserter que `isValidAmount(n)` ⟺ entier ∈ [1, 999 999 999 999], `isValidAmountMinor(n)` ⟺ entier ∈ [0, 999 999 999 999], et la divergence exacte en `n = 0`.
    - Tag : `// Feature: mobile-code-cleanup, Property 1: ...` ; ne pas remplacer les tests OHADA existants.
    - **Validates: Requirements 2.4, 2.5, 5.4**
  - [x]* 2.2 Vérifier/compléter le property test d'arithmétique monétaire et de formatage
    - **Property 2: Arithmétique monétaire non signée et formatage préservant l'entier**
    - Dans un `apps/mobile/src/domain/*.node.test.ts` (ex. `money.property.test.ts` / `__tests__/add-money.property.test.ts`), asserter (`numRuns: 100`) : `addMoney`/`subMoney` jamais négatifs (`subMoney` lève sous zéro), `mulMoney` rejette `qty < 0`, arithmétique inter-devises rejetée, et `formatAmountMinor` préserve exactement l'entier source (chiffres sans séparateurs == décimale entière, aucun flottant/arrondi).
    - Tag : `// Feature: mobile-code-cleanup, Property 2: ...`.
    - **Validates: Requirements 2.6, 5.4**
  - [x]* 2.3 Vérifier/compléter le property test de robustesse du résolveur de tokens
    - **Property 3: Robustesse du résolveur de Jeton_Design (seam d'unification)**
    - Dans `apps/mobile/src/presentation/token-resolver.node.test.ts`, asserter (`numRuns: 100`) : pour toute clé absente + repli arbitraire, `resolveToken(key, fallback) === fallback` sans jamais lever ; pour toute clé présente, renvoie la valeur du token.
    - Tag : `// Feature: mobile-code-cleanup, Property 3: ...`.
    - **Validates: Requirements 4.1, 4.2, 4.3**
  - [-] 2.4 Exécuter les portes après ajout des filets et confirmer l'Etat_Reference_Tests
    - Lancer `npm run typecheck ; npm test` dans `apps/mobile` ; confirmer 104 suites / 471+ passed / 0 failed / 0 skip ajouté / sortie 0 (le nombre de tests peut augmenter si des property tests sont ajoutés, jamais diminuer).
    - Commiter le Lot des filets de sécurité.
    - _Requirements: 8.1, 8.2, 8.3, 8.6_

- [~] 3. Checkpoint - Filets de sécurité en place
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Supprimer les résidus de code mort des Spec_Anterieure (priorité absolue)
  - [~] 4.1 Détecter les résidus Spec_Anterieure via Detection_References
    - Exécuter `npx ts-prune` + recherche de références couvrant imports statiques, imports dynamiques/différés (`import(...)`, `require(...)`), ré-exports de barils (`src/data/index.ts`, `src/domain/index.ts`), et écrans montés sous `app/`.
    - Produire la liste classée (Code_Mort vs conservé) des résidus de `mobile-expo-rewrite`, `mobile-ux-terrain-v2`, `mobile-merchant-suite`, `mobile-voice-first-ui` ; un export ré-exporté par un baril consommé ou utilisé par un test n'est PAS du Code_Mort.
    - _Requirements: 3.1, 3.2, 3.4, 3.5_
  - [~] 4.2 Supprimer le Code_Mort Spec_Anterieure confirmé (≤ 10 fichiers par Lot)
    - Supprimer fichiers/exports/fonctions classés Code_Mort des Spec_Anterieure, sans modifier le comportement observable ; découper en plusieurs Lots si > 10 fichiers.
    - Mettre à jour les barils impactés et retirer les imports désormais inutilisés.
    - _Requirements: 3.3, 3.4, 3.5, 1.1_
  - [~] 4.3 Exécuter les portes et valider/rollback le Lot
    - `npm run typecheck ; npm test` ; si 104/471/0/0/sortie 0 → commiter ; sinon corriger (≤ 3 tentatives) puis rollback intégral au dernier Lot vert et signaler le Lot.
    - Produire le Rapport_Lot (fichiers supprimés/modifiés + catégories à 0).
    - _Requirements: 3.6, 3.7, 1.3, 1.4, 8.4, 9.1, 9.2_

- [ ] 5. Supprimer le reste du code mort (fichiers, exports, fonctions, imports)
  - [~] 5.1 Détecter le Code_Mort résiduel hors Spec_Anterieure
    - Re-exécuter `npx ts-prune` + recherche de références (statique/dynamique, barils, écrans `app/`) sur l'ensemble `apps/mobile/src` + `apps/mobile/app`.
    - _Requirements: 3.1, 3.2, 3.4_
  - [~] 5.2 Supprimer le Code_Mort confirmé et les imports inutilisés (≤ 10 fichiers par Lot)
    - Supprimer les éléments référencés par aucun module de production, aucun test, aucun écran monté ; nettoyer les imports inutilisés détectés (renforcés par `noUnusedLocals`/`noUnusedParameters`).
    - _Requirements: 3.2, 3.3, 3.4, 1.1_
  - [~] 5.3 Exécuter les portes et valider/rollback le Lot
    - `npm run typecheck ; npm test` ; valider (commit + Rapport_Lot) ou corriger (≤ 3) puis rollback ; un skip nouvellement ajouté déclenche le rollback.
    - _Requirements: 3.6, 3.7, 8.3, 8.4, 8.5, 9.1, 9.2_

- [~] 6. Checkpoint - Suppression du code mort terminée
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 7. Unifier les Jeton_Design — couleurs
  - [~] 7.1 Détecter et rediriger les Valeur_Codee_En_Dur de couleur
    - Rechercher les littéraux couleur (`#rrggbb`, `#rgb`, `rgb(...)`, `rgba(...)`) hors `tokens.ts`, `theme.ts`, `token-resolver.ts` ; remplacer chacun par le Jeton_Design équivalent (`theme.ts` / `token-resolver.ts`) à rendu visuel identique. Exclure `tokens.color.overlay` (jeton de charte existant).
    - Si aucun jeton ne correspond, conserver la valeur inchangée et la consigner (fichier, catégorie `color`, valeur) dans le Rapport_Lot. Supprimer toute palette locale dupliquée.
    - _Requirements: 4.1, 4.2, 4.4, 4.5, 1.1_
  - [ ]* 7.2 Vérifier le rendu inchangé par snapshot des composants modifiés
    - Snapshot/rendu des composants touchés : apparence identique, jeton résolu == valeur littérale d'origine.
    - _Requirements: 4.2, 4.3_
  - [~] 7.3 Exécuter les portes et valider/rollback le Lot
    - `npm run typecheck ; npm test` ; valider (commit + Rapport_Lot, dont valeurs non couvertes) ou rollback intégral.
    - _Requirements: 4.6, 4.7, 9.1, 9.5_

- [ ] 8. Unifier les Jeton_Design — espacements, typographies, rayons
  - [~] 8.1 Détecter et rediriger les nombres magiques d'espacement/police/rayon
    - Rechercher les littéraux numériques d'espacement, taille de police et rayon hors `tokens.ts`/`theme.ts`/`token-resolver.ts` ; remplacer par le Jeton_Design correspondant à rendu identique ; conserver et signaler les valeurs sans jeton. Supprimer les échelles locales dupliquées.
    - Découper par catégorie en Lots distincts (espacement, puis typographie, puis rayon) si nécessaire pour rester ≤ 10 fichiers.
    - _Requirements: 4.1, 4.3, 4.4, 4.5, 1.1_
  - [ ]* 8.2 Vérifier le rendu inchangé par snapshot des composants modifiés
    - Snapshot/rendu : apparence identique pour espacements/typo/rayons unifiés.
    - _Requirements: 4.3_
  - [~] 8.3 Exécuter les portes et valider/rollback le Lot
    - `npm run typecheck ; npm test` ; valider (commit + Rapport_Lot) ou rollback intégral.
    - _Requirements: 4.6, 4.7, 9.1, 9.5_

- [~] 9. Checkpoint - Unification des jetons terminée
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 10. Durcir le typage TypeScript (élimination des Any_Injustifie)
  - [~] 10.1 Auditer et classer les occurrences de `any`
    - Rechercher annotations `any`, casts `as any`, génériques implicites dans `apps/mobile/src` ; classer Any_Injustifie vs `any` justifié (justification documentée → conservé inchangé).
    - _Requirements: 5.1, 5.6_
  - [~] 10.2 Remplacer les Any_Injustifie par des types sûrs (≤ 10 fichiers par Lot)
    - Remplacer par `unknown` + garde de rétrécissement, type `readonly`, ou générique explicite ; modifications strictement limitées aux types, sans changer le comportement à l'exécution.
    - Ne PAS fusionner `isValidAmount`/`isValidAmountMinor` ni introduire de montant négatif/signé/flottant ; `tsconfig` reste `strict`.
    - _Requirements: 5.1, 5.2, 5.4_
  - [ ]* 10.3 Confirmer les invariants OHADA via les filets de sécurité
    - Ré-exécuter les property tests Property 1 et Property 2 ; ils doivent rester verts après le durcissement de typage.
    - **Property 1 & Property 2**
    - **Validates: Requirements 2.4, 2.5, 5.4, 2.6**
  - [~] 10.4 Exécuter les portes et valider/rollback le Lot
    - `npm run typecheck` (code 0, zéro erreur) `; npm test` ; valider (commit + Rapport_Lot avec `any` éliminés) ou corriger (≤ 3) puis rollback.
    - _Requirements: 5.3, 5.5, 5.7, 9.1_

- [~] 11. Checkpoint - Durcissement du typage terminé
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 12. Corriger le traitement de terrain des erreurs (Catch_Silencieux)
  - [~] 12.1 Détecter les Catch_Silencieux du code de production
    - Rechercher blocs `catch` vides (`catch {}`, `catch (e) {}`) et captures sans journalisation/propagation/récupération ; exclure les `catch {}` à récupération définie documentée (ex. `sync-engine.ts`).
    - _Requirements: 6.1, 6.2_
  - [~] 12.2 Remplacer chaque Catch_Silencieux par un traitement explicite (≤ 10 fichiers par Lot)
    - Garantir que chaque chemin d'un `catch` réalise au moins une action : journaliser, propager, ou récupérer ; aucun `catch` vide ne subsiste.
    - Pour les anomalies réseau/BD, afficher un Message_Erreur_Non_Bloquant en français en < 1 s, non bloquant, sans détail technique, sans « connexion requise », en préservant données saisies et écran courant — réutiliser le modèle Maps (`ContextualSnackbar` + `snackbar-store`).
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_
  - [ ]* 12.3 Tester le comportement de terrain par tests de composant
    - Déclencher une anomalie réseau/BD simulée → snackbar FR affichée, absence de « connexion requise », autres Region pressables, saisie et navigation préservées.
    - _Requirements: 6.3, 6.4, 6.5, 6.6_
  - [~] 12.4 Exécuter les portes et valider/rollback le Lot
    - `npm run typecheck ; npm test` ; valider (commit + Rapport_Lot avec `catch` corrigés) ou rollback intégral.
    - _Requirements: 6.7, 8.4, 9.1_

- [~] 13. Checkpoint - Traitement des erreurs terminé
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 14. Nettoyer les dépendances inutilisées
  - [~] 14.1 Détecter les Dependance_Inutilisee (double analyse)
    - Exécuter `npx depcheck` sur `apps/mobile` ET une recherche d'usage réel (imports, requires, références dynamiques) ; ne classer inutilisée QUE si les deux analyses ne rapportent aucun usage.
    - Exclure strictement les Dependance_Protegee : `@gorhom/bottom-sheet`, `react-native-gesture-handler`, `react-native-reanimated`.
    - _Requirements: 7.1, 7.3_
  - [~] 14.2 Retirer les dépendances confirmées de `apps/mobile/package.json`
    - Supprimer uniquement les entrées confirmées inutilisées ; conserver inchangées toutes les autres entrées et leurs versions épinglées exactes (sans `^`/`~`). Ne pas modifier les Dependance_Protegee.
    - _Requirements: 7.2, 7.3, 7.4_
  - [~] 14.3 Exécuter les portes et valider/rollback le Lot
    - `npm run typecheck ; npm test` ; si échec, restaurer `package.json` à l'état antérieur au Lot et signaler la dépendance fautive ; sinon commiter + Rapport_Lot (dépendances retirées).
    - _Requirements: 7.5, 7.6, 9.1_

- [ ] 15. Confirmation finale et consolidation des rapports
  - [~] 15.1 Exécuter les portes finales et émettre la FinalConfirmation
    - Lancer `npm run typecheck` (0 erreur) `; npm test` (104 suites / 471 passed / 0 failed / sortie 0).
    - Émettre la confirmation finale UNIQUEMENT si toutes les conditions sont vertes ; sinon produire un message d'échec indiquant la condition non satisfaite et les valeurs observées (sans émettre la confirmation).
    - _Requirements: 9.3, 9.4, 2.7_
  - [~] 15.2 Consolider les Rapport_Lot
    - Agréger tous les Rapport_Lot : pour chacune des six catégories (fichiers supprimés, fichiers modifiés, jetons unifiés, `any` éliminés, `catch` corrigés, dépendances retirées) indiquer compte + liste nominative (catégorie vide = compte 0, liste vide), et lister les valeurs de style non unifiables (jeton manquant).
    - _Requirements: 9.1, 9.2, 9.5_

## Notes

- Les tâches marquées `*` (tests de propriété, snapshots, tests de composant) sont optionnelles et peuvent être différées pour un MVP plus rapide, mais elles protègent les invariants — fortement recommandées.
- Chaque Lot porte sur un seul objectif et ≤ 10 fichiers ; un Lot validé = un commit `chore(cleanup): <objectif>` servant d'ancre de rollback (Req. 1.1, 1.5).
- Les deux portes (Typecheck puis Suite_Test) s'exécutent en run once, PowerShell, séparateur `;`, jamais `&&`, jamais `--watch` (Req. 8.1).
- Critère invariant après chaque Lot : 104 suites / 471 passed / 0 failed / 0 skip ajouté / sortie 0 (Req. 8.2, 8.3).
- Au plus 3 tentatives de correction par Lot, sinon rollback intégral et signalement du Lot (Req. 1.4).
- Si `npm test` est inexploitable, suspendre et signaler sans valider le Lot (Req. 8.7).
- Les filets PBT (Property 1–3) utilisent fast-check v4 (`numRuns ≥ 100`), domaine en `*.node.test.ts`, libellés `Feature: mobile-code-cleanup, Property {n}` (Req. 8.6).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "2.2", "2.3"] },
    { "id": 2, "tasks": ["2.4"] },
    { "id": 3, "tasks": ["4.1"] },
    { "id": 4, "tasks": ["4.2"] },
    { "id": 5, "tasks": ["4.3"] },
    { "id": 6, "tasks": ["5.1"] },
    { "id": 7, "tasks": ["5.2"] },
    { "id": 8, "tasks": ["5.3"] },
    { "id": 9, "tasks": ["7.1"] },
    { "id": 10, "tasks": ["7.2", "7.3"] },
    { "id": 11, "tasks": ["8.1"] },
    { "id": 12, "tasks": ["8.2", "8.3"] },
    { "id": 13, "tasks": ["10.1"] },
    { "id": 14, "tasks": ["10.2"] },
    { "id": 15, "tasks": ["10.3", "10.4"] },
    { "id": 16, "tasks": ["12.1"] },
    { "id": 17, "tasks": ["12.2"] },
    { "id": 18, "tasks": ["12.3", "12.4"] },
    { "id": 19, "tasks": ["14.1"] },
    { "id": 20, "tasks": ["14.2"] },
    { "id": 21, "tasks": ["14.3"] },
    { "id": 22, "tasks": ["15.1"] },
    { "id": 23, "tasks": ["15.2"] }
  ]
}
```
