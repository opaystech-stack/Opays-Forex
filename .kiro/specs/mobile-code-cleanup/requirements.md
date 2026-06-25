# Requirements Document

## Introduction

Cette spec définit une **phase méthodique de refactoring et de nettoyage du code (« Code Cleanup »)**
sur `apps/mobile` (React Native via Expo, TypeScript strict, Clean Architecture `data / domain /
presentation`, état Zustand, persistance Expo SQLite + Drizzle chiffrée SQLCipher). Elle constitue
la **priorité absolue** avant tout nouveau travail de fonctionnalité.

Il s'agit d'un nettoyage **iso-fonctionnel** : le comportement métier et les specs existantes NE
DOIVENT PAS changer. Aucune fonctionnalité n'est ajoutée, retirée ni modifiée. Le périmètre est
strictement la qualité interne du code : suppression de code mort, unification des jetons de design,
durcissement du typage TypeScript, traitement correct des erreurs, et nettoyage des dépendances.

Le nettoyage est exécuté en **petits lots réversibles**. Après chaque lot, la suite de tests
complète est ré-exécutée. **Contrainte dure** : la suite Jest existante (état de référence :
104 suites / 471 tests au vert, code de sortie 0) DOIT rester au vert, avec **zéro test
nouvellement ignoré (skipped)**. La commande de test de référence (Windows PowerShell, exécution
unique) est `npm test` dans `apps/mobile` (équivaut à `jest --ci`, projets `node` + `expo`).

Les piliers non négociables et les règles de steering s'appliquent : **offline-first** (le téléphone
est la source de vérité, JAMAIS de message « connexion requise », état utilisateur préservé),
**sécurité** (aucun secret exposé, requêtes paramétrées), **conformité OHADA** (montants en unités
mineures entières non signées, jamais de flottants ni de signe), **mobile-first Android d'entrée de
gamme**, **français d'abord** pour toute chaîne d'interface, et **exécution Windows PowerShell**
(séparateur `;`, jamais `&&`, tests en mode exécution unique).

**Contrainte critique à préserver (NE PAS modifier)** : deux fonctions de validation OHADA
intentionnellement distinctes DOIVENT rester séparées — `isValidAmount` (montants de vente, ≥ 1
unité mineure) et `isValidAmountMinor` (coquille et dépenses, ≥ 0 unité mineure). Les montants sont
des entiers non signés (≥ 0) dans la plage 0..999 999 999 999 ; le sens d'une opération est porté
par un indicateur distinct `MoneyDirection` (DEBIT/CREDIT, IN/OUT), jamais par le signe. Le
durcissement du typage NE DOIT PAS fusionner ces deux fonctions.

## Glossary

- **App_Mobile** : Application `apps/mobile` d'OpaysBiz (React Native via Expo, TypeScript strict,
  Clean Architecture `data / domain / presentation`, Zustand, Expo SQLite + Drizzle/SQLCipher,
  offline-first).
- **Phase_Nettoyage** : La phase de refactoring iso-fonctionnel définie par cette spec, exécutée en
  Lot successifs sur l'App_Mobile.
- **Lot** : Unité de travail de nettoyage atomique, petite et réversible, suivie d'une ré-exécution
  de la Suite_Test. Un Lot regroupe un ensemble cohérent et limité de modifications.
- **Suite_Test** : La suite de tests automatisés de l'App_Mobile exécutée par `npm test` dans
  `apps/mobile` (équivaut à `jest --ci`, projets `node` + `expo`), comprenant les tests unitaires,
  les tests de composants (`*.test.tsx`) et les tests basés sur les propriétés du domaine
  (`*.node.test.ts`).
- **Etat_Reference_Tests** : L'état initial vérifié de la Suite_Test avant la Phase_Nettoyage :
  104 suites, 471 tests au vert, code de sortie 0, zéro test ignoré (skipped).
- **Test_PBT** : Test basé sur les propriétés (Property-Based Testing) utilisant fast-check v4 ;
  domaine en `*.node.test.ts`, composants en `*.test.tsx` ; libellé au format
  « Feature: {spec}, Property {n} ».
- **Code_Mort** : Fichier, composant, fonction, export ou import de l'App_Mobile qui n'est référencé
  par aucun autre module de production, aucun test de la Suite_Test, ni aucun écran monté.
- **Spec_Anterieure** : Une des specs de refactoring antérieures (`mobile-expo-rewrite`,
  `mobile-ux-terrain-v2`, `mobile-merchant-suite`, `mobile-voice-first-ui`) dont des résidus de code
  peuvent subsister.
- **Detection_References** : Procédure combinant la détection d'imports/exports inutilisés (par
  exemple `ts-prune` ou équivalent) et une recherche de références dans l'ensemble du code de
  l'App_Mobile, exécutée avant toute suppression.
- **Charte_Design** : Source unique des jetons de design (couleurs, espacements, typographie, rayons)
  exposée par `packages/design-system`.
- **Jeton_Design** : Valeur de style nommée et exportée par la Charte_Design (par exemple une
  couleur, un pas d'espacement, une taille de police, un rayon).
- **Valeur_Codee_En_Dur** : Valeur de style littérale écrite directement dans un composant (code
  hexadécimal de couleur, nombre magique d'espacement, taille de police, rayon) au lieu d'un
  Jeton_Design.
- **Audit_Typage** : Revue du typage TypeScript de l'App_Mobile visant à éliminer les `any`
  injustifiés et à renforcer le typage strict.
- **Any_Injustifie** : Occurrence du type `any` non documentée par une justification explicite et
  remplaçable par un type plus sûr (`unknown` avec rétrécissement, type `readonly`, générique
  explicite).
- **Typecheck** : Vérification de types sans émission exécutée par `npm run typecheck` (équivaut à
  `npx tsc --noEmit`) dans `apps/mobile`, avec `tsconfig` en mode `strict`.
- **Catch_Silencieux** : Bloc `catch` qui absorbe une erreur sans la journaliser ni la propager
  (par exemple `catch {}` vide ou `catch` sans journalisation ni relance ni traitement explicite).
- **Message_Erreur_Non_Bloquant** : Message d'erreur explicite en français, non bloquant, cohérent
  avec l'offline-first, affiché lors d'une anomalie réseau ou base de données (SQLite/Drizzle),
  ne contenant jamais de mention « connexion requise » et préservant l'état utilisateur.
- **Dependance_Inutilisee** : Paquet déclaré dans `apps/mobile/package.json` qui n'est importé ni
  utilisé par aucun code de production ni de test de l'App_Mobile, vérifié par `depcheck` et une
  recherche d'usage réel.
- **Dependance_Protegee** : Paquet dont la version épinglée exacte ne doit pas être modifiée ni
  retirée : `@gorhom/bottom-sheet` (épinglé `5.2.3`), ainsi que ses pairs
  `react-native-gesture-handler` et `react-native-reanimated`.
- **Fonctions_Validation_OHADA** : Le couple de fonctions distinctes `isValidAmount` (vente, ≥ 1
  unité mineure) et `isValidAmountMinor` (coquille et dépenses, ≥ 0 unité mineure), qui doivent
  rester séparées.
- **MoneyDirection** : Indicateur de sens d'opération (`DEBIT`/`CREDIT`, `IN`/`OUT`) porté
  séparément de la valeur du montant, le montant restant un entier non signé.
- **Rapport_Lot** : Compte rendu produit pour chaque Lot, listant les fichiers supprimés/modifiés,
  les jetons unifiés, les `any` éliminés, les `catch` corrigés et les dépendances retirées.

## Requirements

### Requirement 1: Exécution en lots petits et réversibles

**User Story:** En tant que mainteneur de l'App_Mobile, je veux que le nettoyage soit découpé en
petits lots réversibles, afin de limiter le risque et de pouvoir annuler un changement défaillant
sans perdre le reste du travail.

#### Acceptance Criteria

1. LA Phase_Nettoyage DOIT décomposer le travail en Lot successifs, chaque Lot portant sur un seul objectif de nettoyage et regroupant au maximum 10 fichiers modifiés.
2. QUAND un Lot est achevé, LA Phase_Nettoyage DOIT exécuter la Suite_Test complète avant de commencer le Lot suivant.
3. IF la Suite_Test ne retourne pas le code de sortie 0 après un Lot, THEN LA Phase_Nettoyage DOIT corriger ou annuler intégralement ce Lot, et ne DOIT PAS commencer le Lot suivant tant que la Suite_Test ne retourne pas le code de sortie 0.
4. IF la Suite_Test ne retourne toujours pas le code de sortie 0 après 3 tentatives de correction d'un même Lot, THEN LA Phase_Nettoyage DOIT annuler intégralement ce Lot, restaurer l'état du code antérieur à ce Lot, et signaler l'échec par un message d'erreur identifiant le Lot concerné.
5. LA Phase_Nettoyage DOIT isoler les modifications de chaque Lot de sorte que l'annulation d'un Lot restaure intégralement l'état du code antérieur à ce Lot, sans modifier les Lot précédents validés.

### Requirement 2: Préservation iso-fonctionnelle du comportement

**User Story:** En tant que responsable produit, je veux que le nettoyage ne change aucun
comportement métier, afin que les fonctionnalités et specs existantes restent intactes.

#### Acceptance Criteria

1. LA Phase_Nettoyage DOIT préserver le comportement métier observable de l'App_Mobile sans ajouter, retirer ni modifier aucune fonctionnalité, le critère de préservation étant que chaque cas de la Suite_Test conserve un verdict (succès ou échec) strictement identique entre l'état antérieur au nettoyage et l'état postérieur au nettoyage.
2. LA Phase_Nettoyage DOIT conserver inchangées les interfaces publiques (signatures exportées et contrats de la couche `domain`) consommées par les tests de la Suite_Test, c'est-à-dire que chaque signature exportée référencée par la Suite_Test DOIT conserver à l'identique son nom, son nombre de paramètres, le type de chaque paramètre et son type de retour.
3. IF une modification de nettoyage altère un comportement observable couvert par un test de la Suite_Test, THEN LA Phase_Nettoyage DOIT annuler intégralement cette modification (rollback vers l'état d'origine), préserver le comportement d'origine, et produire une indication identifiant la modification rejetée.
4. LA Phase_Nettoyage DOIT maintenir les Fonctions_Validation_OHADA `isValidAmount` et `isValidAmountMinor` comme deux fonctions distinctes et séparément invocables, sans les fusionner, sans en supprimer une, et sans rediriger l'une vers l'autre.
5. LA Phase_Nettoyage DOIT conserver `isValidAmount` validant un montant de vente comme entier dans la plage 1 à 999 999 999 999 inclus (toute valeur hors de cette plage, non entière, négative ou nulle étant rejetée), et `isValidAmountMinor` validant un montant de coquille ou de dépense comme entier dans la plage 0 à 999 999 999 999 inclus (toute valeur hors de cette plage, non entière ou négative étant rejetée).
6. LA Phase_Nettoyage DOIT conserver les montants comme entiers non signés (valeur minimale 0, aucune valeur négative) et le sens d'opération porté par `MoneyDirection`, sans introduire de montant négatif ni de représentation à virgule flottante.
7. WHEN la Phase_Nettoyage se termine, THE Phase_Nettoyage DOIT exécuter la totalité de la Suite_Test et n'être considérée comme valide que si 100% des cas qui étaient passants avant le nettoyage demeurent passants après le nettoyage.

### Requirement 3: Détection et suppression du code mort

**User Story:** En tant que mainteneur, je veux supprimer le code mort hérité des specs antérieures,
afin de réduire la dette technique et la surface de maintenance.

#### Acceptance Criteria

1. AVANT toute suppression de code, LA Phase_Nettoyage DOIT exécuter la Detection_References combinant la détection d'imports/exports inutilisés et une recherche de références couvrant les imports statiques, les imports dynamiques/différés, les ré-exports de barils et les écrans montés (routes Expo Router atteignables par la navigation) dans l'ensemble de l'App_Mobile.
2. WHEN la Detection_References identifie un fichier, composant, fonction ou export qui n'est référencé par aucun module de production (via import statique, import dynamique/différé ou ré-export de baril), par aucun test de la Suite_Test, ni par aucun écran monté (route Expo Router atteignable par la navigation), THE Phase_Nettoyage SHALL le classer comme Code_Mort candidat à la suppression.
3. LA Phase_Nettoyage DOIT supprimer les imports inutilisés détectés dans les modules de l'App_Mobile sans modifier le comportement observable.
4. IF un élément est référencé par au moins un module de production (import statique, import dynamique/différé ou ré-export de baril), par au moins un test de la Suite_Test, ou par au moins un écran monté (route Expo Router atteignable par la navigation), THEN LA Phase_Nettoyage NE DOIT PAS le supprimer.
5. LA Phase_Nettoyage DOIT traiter les résidus de code issus des Spec_Anterieure (`mobile-expo-rewrite`, `mobile-ux-terrain-v2`, `mobile-merchant-suite`, `mobile-voice-first-ui`) dans les premiers Lot de suppression, avant tout autre Code_Mort.
6. WHEN un Code_Mort est supprimé dans un Lot, THE Phase_Nettoyage SHALL ré-exécuter la Suite_Test complète et confirmer le code de sortie 0 avant de valider le Lot.
7. IF la suppression d'un Code_Mort dans un Lot fait échouer la Suite_Test (code de sortie différent de 0) ou rend un test nouvellement ignoré, THEN LA Phase_Nettoyage DOIT annuler intégralement la suppression de ce Lot et restaurer l'état du code antérieur au Lot.

### Requirement 4: Unification des jetons de design

**User Story:** En tant que mainteneur de l'interface, je veux que tous les styles référencent la
charte unifiée, afin d'éliminer les constantes dupliquées et d'assurer la cohérence visuelle.

#### Acceptance Criteria

1. À l'achèvement de la Phase_Nettoyage, les composants de l'App_Mobile DOIVENT référencer exclusivement les Jeton_Design de la Charte_Design (`packages/design-system`) pour les couleurs, espacements, typographies et rayons, aucune valeur de style de ces quatre catégories ne devant subsister hors de la Charte_Design.
2. WHEN une Valeur_Codee_En_Dur de couleur (code hexadécimal, `rgb` ou `rgba`) est présente dans un composant, THE Phase_Nettoyage SHALL la remplacer par le Jeton_Design correspondant de la Charte_Design en préservant un rendu visuel identique.
3. WHEN une Valeur_Codee_En_Dur numérique d'espacement, de taille de police ou de rayon est présente dans un composant, THE Phase_Nettoyage SHALL la remplacer par le Jeton_Design correspondant de la Charte_Design en préservant un rendu visuel identique.
4. LA Phase_Nettoyage DOIT supprimer toute palette de couleurs locale dupliquée et toute échelle d'espacement locale dupliquée, aucune définition locale d'une valeur déjà fournie par la Charte_Design ne devant subsister.
5. IF aucun Jeton_Design n'existe dans la Charte_Design pour une valeur de style rencontrée, THEN LA Phase_Nettoyage DOIT conserver la valeur inchangée et la signaler dans le Rapport_Lot (fichier ou composant concerné, catégorie de style, valeur non couverte) plutôt que d'inventer un jeton ou de modifier l'apparence.
6. WHEN une unification de jetons est appliquée dans un Lot, THE Phase_Nettoyage SHALL ré-exécuter la Suite_Test et confirmer le code de sortie 0 avant de valider le Lot.
7. IF la Suite_Test retourne un code de sortie différent de 0 après une unification de jetons dans un Lot, THEN LA Phase_Nettoyage DOIT annuler intégralement ce Lot, restaurer l'état du code antérieur au Lot, et signaler l'échec dans le Rapport_Lot.

### Requirement 5: Audit et durcissement du typage TypeScript

**User Story:** En tant que développeur, je veux un typage strict sans `any` injustifié, afin
d'améliorer la sûreté du code et de détecter les erreurs à la compilation.

#### Acceptance Criteria

1. WHEN l'Audit_Typage identifie un Any_Injustifie dans l'App_Mobile, THE Phase_Nettoyage SHALL le remplacer par un type plus sûr (`unknown` avec rétrécissement, type `readonly`, ou générique explicite).
2. LA Phase_Nettoyage DOIT conserver le `tsconfig` de l'App_Mobile en mode `strict`.
3. WHEN le Typecheck est exécuté après l'Audit_Typage, THE Typecheck SHALL retourner zéro erreur (code de sortie 0).
4. LA Phase_Nettoyage NE DOIT PAS modifier le comportement à l'exécution lors d'un changement de typage, les modifications restant strictement limitées aux annotations et déclarations de types, sans fusionner les Fonctions_Validation_OHADA `isValidAmount` et `isValidAmountMinor` ni introduire de montant négatif, signé ou flottant.
5. WHEN un durcissement de typage est appliqué dans un Lot, THE Phase_Nettoyage SHALL ré-exécuter la Suite_Test et confirmer le code de sortie 0 avant de valider le Lot.
6. IF une occurrence du type `any` est accompagnée d'une justification explicite documentée dans le code, THEN LA Phase_Nettoyage NE DOIT PAS la remplacer et DOIT la conserver inchangée.
7. IF le Typecheck retourne au moins une erreur (code de sortie non nul) après un durcissement de typage dans un Lot, THEN LA Phase_Nettoyage DOIT corriger ou annuler intégralement ce Lot et restaurer l'état du code antérieur au Lot avant de poursuivre.

### Requirement 6: Traitement de terrain des erreurs

**User Story:** En tant que commerçant utilisant l'app hors-ligne, je veux des erreurs explicites et
non bloquantes, afin de ne jamais perdre mon travail ni voir « connexion requise ».

#### Acceptance Criteria

1. WHEN un Catch_Silencieux est identifié dans l'App_Mobile, THE Phase_Nettoyage SHALL le remplacer par un traitement qui réalise explicitement au moins l'une des trois actions suivantes pour chaque chemin d'exécution du bloc : journaliser l'erreur, la propager à l'appelant, ou la traiter par une logique de récupération définie, sans laisser aucun chemin d'exécution sans l'une de ces trois actions.
2. LA Phase_Nettoyage NE DOIT laisser subsister aucun bloc `catch` vide (zéro instruction exécutable) dans le code de production de l'App_Mobile.
3. IF une anomalie réseau ou base de données (SQLite/Drizzle) survient pendant une opération utilisateur, THEN L'App_Mobile DOIT afficher, dans un délai inférieur à 1 seconde, un Message_Erreur_Non_Bloquant rédigé en français, qui n'interrompt pas la saisie en cours et laisse les autres Region interactives, sans révéler à l'utilisateur de détail technique brut (trace d'appel, code interne).
4. L'App_Mobile NE DOIT JAMAIS afficher de message « connexion requise » lors du traitement d'une anomalie réseau ou base de données.
5. WHEN une anomalie réseau ou base de données survient pendant une opération utilisateur, THE App_Mobile SHALL conserver sans perte l'intégralité des données saisies non encore validées et maintenir l'écran courant sans redirection ni réinitialisation de la navigation.
6. LA Phase_Nettoyage DOIT garantir que tout Message_Erreur_Non_Bloquant de l'App_Mobile présente le même comportement observable que la coquille Maps (`mobile-maps-shell-ui`) : message rédigé en français, non bloquant (les autres Region restent accessibles), préservation du contexte et des données courantes sans perte, et absence de message « connexion requise ».
7. WHEN une correction de traitement d'erreur est appliquée dans un Lot, THE Phase_Nettoyage SHALL ré-exécuter la totalité de la Suite_Test et confirmer un code de sortie 0 (zéro test en échec, zéro régression) avant de valider le Lot.

### Requirement 7: Nettoyage des dépendances

**User Story:** En tant que mainteneur, je veux retirer les dépendances inutilisées, afin d'alléger
l'installation et de réduire la surface de sécurité, sans casser les dépendances critiques.

#### Acceptance Criteria

1. AVANT de retirer une dépendance, LA Phase_Nettoyage DOIT exécuter `depcheck` sur `apps/mobile` ET une recherche d'usage réel (imports, requires, références dynamiques) dans le code source de l'App_Mobile, et NE classer une dépendance comme Dependance_Inutilisee QUE SI les deux analyses ne rapportent aucun usage.
2. WHEN une Dependance_Inutilisee est confirmée par les deux analyses, THE Phase_Nettoyage SHALL la retirer de `apps/mobile/package.json` en conservant inchangées toutes les autres entrées de dépendances.
3. IF une dépendance candidate au retrait fait partie des Dependance_Protegee (`@gorhom/bottom-sheet` épinglé `5.2.3`, `react-native-gesture-handler`, `react-native-reanimated`), THEN LA Phase_Nettoyage NE DOIT NI la retirer NI modifier sa version, et DOIT l'exclure de la liste des retraits.
4. LA Phase_Nettoyage DOIT conserver les versions épinglées exactes (sans préfixe `^`, `~` ni plage de versions) de toutes les dépendances restantes dans `apps/mobile/package.json`.
5. WHEN un retrait de dépendance est appliqué dans un Lot, THE Phase_Nettoyage SHALL ré-exécuter la Suite_Test et confirmer un code de sortie égal à 0 avant de valider le Lot.
6. IF la Suite_Test retourne un code de sortie différent de 0 après un retrait, THEN LA Phase_Nettoyage DOIT annuler les retraits du Lot, restaurer `apps/mobile/package.json` à son état antérieur au Lot, et signaler un message d'erreur indiquant la dépendance dont le retrait a provoqué l'échec.

### Requirement 8: Préservation de la suite de tests (non négociable)

**User Story:** En tant que responsable qualité, je veux que la suite de tests reste verte après
chaque lot, afin de garantir qu'aucune régression n'est introduite par le nettoyage.

#### Acceptance Criteria

1. WHEN un Lot est achevé, THE Phase_Nettoyage SHALL exécuter la Suite_Test complète via `npm test` dans `apps/mobile` en mode exécution unique (sans `--watch`), et SHALL considérer l'exécution comme terminée dès l'obtention d'un code de sortie.
2. APRÈS chaque Lot, LA Suite_Test DOIT conserver l'Etat_Reference_Tests exact : 104 suites exécutées, 471 tests au statut « passed », 0 test au statut « failed », et code de sortie 0.
3. APRÈS chaque Lot, LA Phase_Nettoyage NE DOIT introduire aucun test au statut « skipped »/« todo » supplémentaire par rapport au nombre de tests ignorés enregistré dans l'Etat_Reference_Tests.
4. IF, après un Lot, le nombre de tests « passed » est inférieur à 471, OU le code de sortie est différent de 0, OU au moins un test est passé au statut « failed » ou « skipped », THEN LA Phase_Nettoyage DOIT, avant de démarrer le Lot suivant, soit rétablir l'Etat_Reference_Tests par correction, soit annuler intégralement les modifications du Lot fautif (rollback complet), et SHALL signaler l'échec du Lot.
5. LA Phase_Nettoyage NE DOIT PAS supprimer, renommer hors convention, commenter ni désactiver (skip) un test de la Suite_Test dans le but de faire passer un Lot.
6. LA Phase_Nettoyage DOIT préserver le format de libellé des Test_PBT (« Feature: {spec}, Property {n} ») ainsi que l'emplacement des tests : tests de domaine dans des fichiers `*.node.test.ts`, tests de composants dans des fichiers `*.test.tsx`.
7. IF l'exécution de `npm test` ne peut aboutir à un code de sortie exploitable (échec d'infrastructure de test, dépendances manquantes, interruption), THEN LA Phase_Nettoyage DOIT suspendre la progression vers le Lot suivant et signaler l'impossibilité de vérifier l'Etat_Reference_Tests, sans valider le Lot en cours.

### Requirement 9: Rapport par lot et confirmation finale

**User Story:** En tant que responsable produit, je veux un compte rendu par lot et une confirmation
finale, afin de suivre précisément ce qui a été nettoyé et de valider l'état final.

#### Acceptance Criteria

1. WHEN un Lot est validé, THE Phase_Nettoyage SHALL produire un Rapport_Lot indiquant, pour chacune des catégories suivantes, le nombre d'éléments concernés ainsi que la liste nominative correspondante : fichiers supprimés, fichiers modifiés, jetons unifiés, occurrences `any` éliminées, blocs `catch` corrigés et dépendances retirées.
2. WHEN une catégorie d'un Lot ne comporte aucun élément, THE Phase_Nettoyage SHALL faire figurer cette catégorie dans le Rapport_Lot avec un compte égal à zéro et une liste vide.
3. WHEN tous les Lot sont achevés, THE Phase_Nettoyage SHALL produire une confirmation finale attestant que le Typecheck retourne zéro erreur et que la Suite_Test compte 471 tests au vert sur 104 suites avec code de sortie 0.
4. IF, à l'achèvement de tous les Lot, le Typecheck retourne au moins une erreur, ou la Suite_Test compte moins de 471 tests au vert, ou moins de 104 suites au vert, ou un code de sortie différent de 0, THEN LA Phase_Nettoyage DOIT s'abstenir d'émettre la confirmation finale et produire un message d'échec indiquant la condition non satisfaite ainsi que les valeurs observées.
5. IF un élément de style n'a pas pu être unifié faute de Jeton_Design correspondant, THEN LA Phase_Nettoyage DOIT le mentionner explicitement dans le Rapport_Lot concerné, en identifiant l'élément de style et le Jeton_Design manquant.

