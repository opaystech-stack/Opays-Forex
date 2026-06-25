# Design Document

## Overview

Cette conception décrit **comment exécuter la Phase_Nettoyage** de `apps/mobile` de manière
**iso-fonctionnelle, réversible et vérifiable**. Le livrable n'est pas une nouvelle fonctionnalité
applicative : c'est un **processus de refactoring outillé**, découpé en Lot atomiques, dont chaque
étape est encadrée par des **portes de sécurité** (Suite_Test verte, Typecheck zéro erreur,
rollback) garantissant qu'aucun comportement métier observable n'est altéré.

La cible est l'application mobile OpaysBiz : React Native via Expo (SDK 56 épinglé), TypeScript
`strict`, Clean Architecture `data / domain / presentation`, état Zustand, persistance Expo SQLite +
Drizzle/SQLCipher, offline-first. L'état de référence vérifié est **104 suites / 471 tests au vert,
code de sortie 0, zéro test ignoré** via `npm test` (`jest --ci`, projets `node` + `expo`).

Le périmètre couvre cinq axes de qualité interne, traités dans cet ordre de priorité :

1. **Suppression du code mort** (résidus des Spec_Anterieure en premier) ;
2. **Unification des Jeton_Design** (couleurs, espacements, typographies, rayons → `packages/design-system`) ;
3. **Durcissement du typage** (`any` injustifiés → types sûrs, `tsconfig` strict préservé) ;
4. **Traitement de terrain des erreurs** (suppression des Catch_Silencieux, messages FR non bloquants) ;
5. **Nettoyage des dépendances** (`depcheck` + usage réel, Dependance_Protegee exclues).

**Contrainte transverse non négociable :** après chaque Lot, la Suite_Test conserve exactement
l'Etat_Reference_Tests, et le couple de validateurs OHADA `isValidAmount` (≥ 1) /
`isValidAmountMinor` (≥ 0) reste **deux fonctions distinctes**, les montants restant des entiers non
signés dont le sens est porté par `MoneyDirection`.

### Décisions de conception structurantes

| Décision | Rationale |
|----------|-----------|
| Lot ≤ 10 fichiers, un seul objectif par Lot | Limite la surface d'un rollback et rend chaque échec diagnosticable (Req. 1.1, 1.5). |
| Le rollback s'appuie sur git (commit par Lot validé) | L'isolation Lot-par-Lot exige un point de restauration intègre ; le commit du dernier Lot vert est l'ancre de restauration (Req. 1.5, 2.3, 8.4). |
| Détection avant suppression (`ts-prune` + grep ; `depcheck` + usage réel) | Évite les faux positifs (imports dynamiques, ré-exports de barils, routes Expo Router montées) avant toute action destructive (Req. 3.1, 7.1). |
| `theme.ts` + `token-resolver.ts` déjà en place comme seam de tokens | L'unification consiste à **rediriger** les valeurs codées en dur vers ce seam existant, pas à créer un nouveau mécanisme (Req. 4.1–4.4). |
| Aucune fusion des validateurs OHADA | Invariant métier explicite : `isValidAmount` et `isValidAmountMinor` ont des bornes basses différentes (1 vs 0) et des usages disjoints (ventes vs coquille/dépenses) (Req. 2.4, 2.5, 5.4). |
| La Suite_Test est l'oracle d'iso-fonctionnalité | Le critère de préservation est l'**égalité du verdict par cas de test** avant/après ; aucun test n'est supprimé, renommé hors convention, commenté ni skippé pour faire passer un Lot (Req. 2.1, 8.5). |

## Architecture

La Phase_Nettoyage est une **boucle de contrôle** répétée par Lot. Chaque itération suit la même
séquence : sélection d'un objectif, détection/analyse, application bornée (≤ 10 fichiers),
exécution de la porte de tests, puis validation (commit + Rapport_Lot) ou rollback.

```mermaid
flowchart TD
    A[Sélection du prochain Lot<br/>1 objectif, <= 10 fichiers] --> B[Détection / Analyse<br/>ts-prune, depcheck, grep, audit typage]
    B --> C[Application des modifications<br/>iso-fonctionnelles]
    C --> D[Porte Typecheck<br/>npm run typecheck]
    D -->|code != 0| R[Rollback Lot<br/>git restore au dernier Lot vert]
    D -->|code 0| E[Porte Suite_Test<br/>npm test = jest --ci]
    E -->|471 verts / 104 suites / sortie 0<br/>0 skip ajouté| F[Valider le Lot<br/>commit + Rapport_Lot]
    E -->|régression / skip / sortie != 0| G{3 tentatives<br/>de correction ?}
    G -->|non| C
    G -->|oui| R
    R --> H[Signaler l'échec du Lot]
    F --> I{Reste-t-il un objectif ?}
    I -->|oui| A
    I -->|non| J[Confirmation finale<br/>Typecheck 0 + 471/104 + sortie 0]
```

### Ordre des Lot (séquencement global)

1. **Lot de suppression — résidus Spec_Anterieure** (`mobile-expo-rewrite`, `mobile-ux-terrain-v2`,
   `mobile-merchant-suite`, `mobile-voice-first-ui`) : traités **avant tout autre Code_Mort**
   (Req. 3.5).
2. **Lots de suppression — autre Code_Mort** (fichiers, exports, fonctions, imports inutilisés).
3. **Lots d'unification des Jeton_Design** (par catégorie : couleurs, puis espacements, puis
   typographies, puis rayons).
4. **Lots de durcissement du typage** (élimination des `any` injustifiés).
5. **Lots de traitement des erreurs** (Catch_Silencieux, messages FR non bloquants).
6. **Lots de nettoyage des dépendances** (`depcheck` + usage réel, hors Dependance_Protegee).

L'axe « suppression » est volontairement placé en tête : retirer le code mort réduit le volume à
auditer pour les axes suivants (typage, erreurs, dépendances).

### Portes de sécurité (gates)

| Porte | Commande (Windows PowerShell, run once) | Critère de passage |
|-------|------------------------------------------|--------------------|
| Typecheck | `npm run typecheck` dans `apps/mobile` (`tsc --noEmit`) | Code de sortie 0 (Req. 5.3, 5.7) |
| Suite_Test | `npm test` dans `apps/mobile` (`jest --ci`) | 104 suites, 471 « passed », 0 « failed », 0 skip ajouté, sortie 0 (Req. 8.1–8.4) |

Les deux portes sont exécutées en **mode exécution unique** (jamais `--watch`), séparateur de
commandes PowerShell `;` (jamais `&&`). Si `npm test` ne peut produire un code de sortie exploitable
(échec d'infrastructure, dépendances manquantes, interruption), la progression est **suspendue** et
l'impossibilité de vérifier l'Etat_Reference_Tests est signalée, sans valider le Lot (Req. 8.7).

### Mécanisme d'isolation et de rollback

- Chaque Lot validé donne lieu à **un commit dédié** (convention `chore(cleanup): <objectif du Lot>`),
  qui devient le **point d'ancrage de restauration** du Lot suivant.
- Un rollback restaure intégralement l'arbre de travail à l'état du dernier Lot vert
  (`git restore` / `git reset` vers ce commit), sans toucher aux Lot précédents validés (Req. 1.5,
  8.4). Les opérations git destructives ne sont employées que dans le périmètre du Lot courant et
  signalées.
- Au plus **3 tentatives de correction** d'un même Lot ; au-delà, rollback obligatoire et signalement
  identifiant le Lot (Req. 1.4).

## Components and Interfaces

La Phase_Nettoyage combine des **procédures outillées** (analyse statique exécutée par l'agent) et
des **garde-fous vérifiables** (tests, typecheck). Les « composants » ci-dessous décrivent les
responsabilités de chaque étape ; ils ne sont pas du code applicatif livré dans `apps/mobile` mais
le contrat d'exécution du processus, plus les artefacts produits (Rapport_Lot, confirmation finale).

### Detection_References (suppression de code mort)

- **Entrée :** l'arbre `apps/mobile/src` + `apps/mobile/app` (routes Expo Router) + la Suite_Test.
- **Outils :** `npx ts-prune` (ou équivalent) pour les exports inutilisés ; recherche de références
  (grep/ripgrep) couvrant imports statiques, imports dynamiques/différés (`import(...)`,
  `require(...)`), ré-exports de barils (`src/data/index.ts`, `src/domain/index.ts`), et écrans
  montés sous `app/` (routes atteignables par navigation).
- **Sortie :** liste d'éléments **classés Code_Mort** (référencés par aucun module de production,
  aucun test, aucun écran monté) versus **conservés** (au moins une référence) (Req. 3.1, 3.2, 3.4).
- **Garde-fou :** un export ré-exporté par un baril consommé, ou une fonction utilisée seulement par
  un test, n'est **pas** du Code_Mort.

### TokenUnifier (unification des Jeton_Design)

- **Source unique :** `packages/design-system/tokens.ts`, consommée via `src/presentation/theme.ts`
  et `src/presentation/token-resolver.ts` (seam existant). L'unification **redirige** les
  Valeur_Codee_En_Dur vers ces accès, sans créer de nouveau mécanisme.
- **Détection :** recherche des littéraux de style dans les composants — couleurs (`#rrggbb`,
  `#rgb`, `rgb(...)`, `rgba(...)`), nombres magiques d'espacement / taille de police / rayon — hors
  `tokens.ts`, `theme.ts` et `token-resolver.ts`.
- **Remplacement :** chaque littéral est remplacé par le Jeton_Design correspondant **à rendu visuel
  identique** (Req. 4.2, 4.3). Les palettes/échelles locales dupliquées sont supprimées (Req. 4.4).
- **Cas non couvert :** si aucun Jeton_Design n'existe pour une valeur, **conserver la valeur
  inchangée** et la signaler dans le Rapport_Lot (fichier, catégorie, valeur), sans inventer de jeton
  ni modifier l'apparence (Req. 4.5, 9.5).
- **Exclusion connue :** la couleur sémantique `tokens.color.overlay` (`rgba(15,42,54,0.72)`) est
  **déjà** un jeton de charte (scrim Mode_Vocal), pas une Valeur_Codee_En_Dur.

### TypingAudit (durcissement du typage)

- **Détection :** recherche des occurrences de `any` (annotations, casts `as any`, génériques
  implicites) dans `apps/mobile/src`.
- **Classement :** un `any` accompagné d'une **justification explicite documentée** dans le code est
  **conservé** (Req. 5.6) ; un Any_Injustifie est remplacé par un type plus sûr (`unknown` + garde de
  rétrécissement, type `readonly`, ou générique explicite) (Req. 5.1).
- **Invariant :** modifications **strictement limitées aux types** (annotations/déclarations), sans
  changer le comportement à l'exécution, sans fusionner les validateurs OHADA, sans introduire de
  montant négatif/signé/flottant (Req. 5.4). `tsconfig` reste `strict` (Req. 5.2).

### ErrorHandlingFixer (traitement de terrain des erreurs)

- **Détection :** blocs `catch` vides (`catch {}`, `catch (e) {}` sans instruction) et Catch_Silencieux
  (capture sans journalisation, propagation ni récupération) dans le code de production.
- **Remplacement :** chaque chemin d'exécution d'un `catch` réalise **au moins une** des trois
  actions : journaliser, propager, ou récupérer par une logique définie (Req. 6.1, 6.2).
- **Comportement de terrain :** sur anomalie réseau ou base (SQLite/Drizzle), afficher un
  Message_Erreur_Non_Bloquant **en français, en < 1 s**, qui n'interrompt pas la saisie, laisse les
  autres Region interactives, ne révèle aucun détail technique brut, **ne dit jamais « connexion
  requise »**, et préserve sans perte les données saisies et l'écran courant (Req. 6.3, 6.4, 6.5).
- **Référence de comportement :** identique à la coquille Maps (`mobile-maps-shell-ui`) — modèle
  `ContextualSnackbar` + `snackbar-store` (FR, non bloquant, préservation du contexte) (Req. 6.6).

### DependencyCleaner (nettoyage des dépendances)

- **Détection :** `npx depcheck` sur `apps/mobile` **ET** recherche d'usage réel (imports, requires,
  références dynamiques). Une dépendance n'est Dependance_Inutilisee **que si les deux analyses** ne
  rapportent aucun usage (Req. 7.1).
- **Retrait :** suppression de l'entrée de `apps/mobile/package.json`, toutes les autres entrées
  inchangées (Req. 7.2). Les **versions épinglées exactes** (sans `^`/`~`) sont préservées (Req. 7.4).
- **Exclusion stricte :** les Dependance_Protegee — `@gorhom/bottom-sheet` (épinglé `5.2.3`) et ses
  pairs `react-native-gesture-handler`, `react-native-reanimated` — ne sont **ni retirées ni
  modifiées** (Req. 7.3).

> **Note d'état observée :** `apps/mobile/package.json` déclare `@gorhom/bottom-sheet: "^5.2.3"`
> (préfixe `^`). Conformément à Req. 7.3, ce paquet est une Dependance_Protegee dont la version ne
> doit **pas** être modifiée par la Phase_Nettoyage ; la convergence vers un épinglage exact
> `5.2.3` (Req. 7.4) reste subordonnée à la contrainte 7.3 et, si réalisée, doit préserver à
> l'identique la résolution effective et être signalée dans le Rapport_Lot.

### TestGate (porte de préservation de la suite)

- **Rôle :** exécuter `npm test` (jest --ci) après chaque Lot et comparer le résultat à
  l'Etat_Reference_Tests. Décision binaire : **valider** (471/104/sortie 0, 0 skip ajouté) ou
  **corriger/rollback** (Req. 8.1–8.5). Préserve le format de libellé Test_PBT
  (« Feature: {spec}, Property {n} ») et l'emplacement des tests (`*.node.test.ts` domaine,
  `*.test.tsx` composants) (Req. 8.6).

### BatchReport (Rapport_Lot) et FinalConfirmation

- **Rapport_Lot :** produit à chaque Lot validé ; pour **chacune** des six catégories — fichiers
  supprimés, fichiers modifiés, jetons unifiés, occurrences `any` éliminées, blocs `catch` corrigés,
  dépendances retirées — il indique le **compte** et la **liste nominative** ; une catégorie vide
  figure avec un compte `0` et une liste vide (Req. 9.1, 9.2). Les valeurs de style non unifiables
  (Jeton_Design manquant) y sont explicitement mentionnées (Req. 4.5, 9.5).
- **FinalConfirmation :** émise **uniquement si** Typecheck = 0 erreur **et** Suite_Test = 471 verts /
  104 suites / sortie 0 ; sinon, un message d'échec indique la condition non satisfaite et les
  valeurs observées (Req. 9.3, 9.4).

## Data Models

Les modèles ci-dessous décrivent les **artefacts du processus** (et non un schéma persistant). Ils
sont représentés en TypeScript pour la précision, mais peuvent être matérialisés en Markdown dans le
Rapport_Lot.

```typescript
/** État de référence vérifié de la Suite_Test (invariant à préserver après chaque Lot). */
interface EtatReferenceTests {
  readonly suites: 104;
  readonly testsPassed: 471;
  readonly testsFailed: 0;
  readonly testsSkippedBaseline: number; // nombre de skip de référence (0 attendu)
  readonly exitCode: 0;
}

/** Verdict d'un cas de test, pour comparer l'iso-fonctionnalité avant/après un Lot. */
type TestVerdict = 'passed' | 'failed' | 'skipped' | 'todo';

/** Résultat brut d'une exécution de la porte de tests pour un Lot. */
interface TestRunResult {
  readonly suites: number;
  readonly passed: number;
  readonly failed: number;
  readonly skipped: number;
  readonly exitCode: number;
  readonly runnable: boolean; // false si infra de test inexploitable (Req. 8.7)
}

/** Axe de nettoyage couvert par un Lot (un seul objectif par Lot — Req. 1.1). */
type CleanupAxis =
  | 'dead-code'
  | 'design-tokens'
  | 'typing'
  | 'error-handling'
  | 'dependencies';

/** Catégorie de style éligible à l'unification des Jeton_Design. */
type StyleCategory = 'color' | 'spacing' | 'typography' | 'radius';

/** Élément classé par la Detection_References. */
interface ReferenceClassification {
  readonly target: string;            // chemin de fichier / nom d'export
  readonly referencedByProduction: boolean;
  readonly referencedByTests: boolean;
  readonly referencedByMountedScreen: boolean;
  readonly isDeadCode: boolean;       // vrai SSI les trois ci-dessus sont faux (Req. 3.2)
  readonly fromPriorSpec?: 'mobile-expo-rewrite' | 'mobile-ux-terrain-v2'
    | 'mobile-merchant-suite' | 'mobile-voice-first-ui';
}

/** Valeur de style non unifiable faute de Jeton_Design (signalée — Req. 4.5, 9.5). */
interface UncoveredStyleValue {
  readonly file: string;
  readonly category: StyleCategory;
  readonly literalValue: string;      // ex. "#abc123", "13", "7"
  readonly missingTokenHint: string;  // jeton attendu absent de la Charte_Design
}

/** Compte + liste nominative d'une catégorie du Rapport_Lot (Req. 9.1, 9.2). */
interface ReportCategory {
  readonly count: number;             // 0 si vide
  readonly items: readonly string[];  // liste vide si count === 0
}

/** Rapport_Lot produit pour chaque Lot validé (Req. 9.1, 9.2). */
interface RapportLot {
  readonly batchId: string;
  readonly axis: CleanupAxis;
  readonly filesDeleted: ReportCategory;
  readonly filesModified: ReportCategory;
  readonly tokensUnified: ReportCategory;
  readonly anyEliminated: ReportCategory;
  readonly catchFixed: ReportCategory;
  readonly dependenciesRemoved: ReportCategory;
  readonly uncoveredStyleValues: readonly UncoveredStyleValue[]; // Req. 4.5, 9.5
  readonly testRun: TestRunResult;    // doit refléter l'Etat_Reference_Tests
}

/** Confirmation finale (émise seulement si toutes les conditions sont vertes — Req. 9.3, 9.4). */
interface FinalConfirmation {
  readonly typecheckErrors: 0;
  readonly suites: 104;
  readonly testsPassed: 471;
  readonly exitCode: 0;
}

/** Dépendances dont la version/présence est gelée (Req. 7.3). */
const DEPENDANCES_PROTEGEES = [
  '@gorhom/bottom-sheet',          // épinglé 5.2.3
  'react-native-gesture-handler',
  'react-native-reanimated',
] as const;
```

### Invariants OHADA à préserver (rappel, source `src/domain/money.ts`)

| Fonction | Borne basse | Borne haute | Usage | Doit rester |
|----------|-------------|-------------|-------|-------------|
| `isValidAmount(n)` | 1 (`MIN_AMOUNT_MINOR`) | 999 999 999 999 (`MAX_AMOUNT_MINOR`) | Montants de vente | Distincte, non fusionnée (Req. 2.4, 2.5) |
| `isValidAmountMinor(n)` | 0 (`AMOUNT_MINOR_MIN`) | 999 999 999 999 (`AMOUNT_MINOR_MAX`) | Coquille & dépenses | Distincte, non fusionnée (Req. 2.4, 2.5) |

Les montants sont des **entiers non signés** ; le sens d'opération est porté par `MoneyDirection`
(`DEBIT`/`CREDIT`, `IN`/`OUT`), jamais par le signe (Req. 2.6). `subMoney` interdit un résultat
négatif, `mulMoney` interdit une quantité négative, `formatAmountMinor` préserve la valeur entière
source sans flottant ni arrondi.

## Correctness Properties

*Une propriété est une caractéristique ou un comportement qui doit rester vrai pour toutes les
exécutions valides du système — un énoncé formel de ce que le système doit faire. Les propriétés
font le pont entre les spécifications lisibles par l'humain et des garanties de correction
vérifiables par la machine.*

**Applicabilité du PBT — périmètre limité et assumé.** Cette spec est un **processus de
refactoring iso-fonctionnel**. La très grande majorité des critères d'acceptation décrivent une
**discipline d'exécution** (Lot, portes de tests, rollback), un **état final structurel** (absence
de littéraux de style, absence de `catch` vides, dépendances retirées), ou un **comportement
d'outils** (`ts-prune`, `depcheck`, `git`, `tsc`, `jest`). Ces critères se vérifient par la
Suite_Test elle-même, le Typecheck, l'analyse statique (grep/AST) et des tests d'exemple/snapshot —
**pas** par property-based testing (voir § Testing Strategy).

Le PBT ne s'applique qu'à un **sous-ensemble** : les **invariants du domaine pur** (`src/domain/money.ts`)
que le nettoyage **doit préserver** sans les altérer, plus la **robustesse du résolveur de tokens**
(seam d'unification). Ces propriétés agissent comme des **filets de sécurité golden** : si un Lot de
durcissement de typage ou d'unification venait à modifier le comportement OHADA ou le résolveur,
ces propriétés échoueraient. Elles utilisent **fast-check v4** (déjà épinglé), domaine en
`*.node.test.ts`.

### Property 1: Validateurs OHADA — bornes exactes et distinction préservées

*Pour tout* nombre `n` (entier ou flottant, positif, négatif, nul, hors plage, `NaN`/`Infinity`),
`isValidAmount(n)` est vrai **si et seulement si** `n` est un entier dans `[1, 999 999 999 999]`, et
`isValidAmountMinor(n)` est vrai **si et seulement si** `n` est un entier dans
`[0, 999 999 999 999]`. Il en découle que les deux fonctions **divergent exactement en `n = 0`**
(`isValidAmountMinor(0) === true`, `isValidAmount(0) === false`) et concordent ailleurs : elles
restent donc **deux fonctions distinctes et non fusionnées**.

**Validates: Requirements 2.4, 2.5, 5.4**

### Property 2: Arithmétique monétaire non signée et formatage préservant l'entier

*Pour tout* couple de montants `Money` valides de même devise (`amountMinor` entier dans
`[0, 999 999 999 999]`, devise ISO 4217 connue) et *pour toute* quantité entière `qty ≥ 0` :
`addMoney` et `subMoney` ne produisent **jamais** de montant négatif (et `subMoney` lève si le
résultat passerait sous zéro), `mulMoney` rejette toute `qty < 0`, l'arithmétique inter-devises est
rejetée, et `formatAmountMinor(amountMinor, currency)` produit une chaîne dont les chiffres, une fois
les séparateurs de milliers retirés, **égalent exactement** la représentation décimale entière de
`amountMinor` (aucune conversion en flottant, aucun arrondi). Le sens d'opération reste porté par
`MoneyDirection`, jamais par le signe de la valeur.

**Validates: Requirements 2.6, 5.4**

### Property 3: Robustesse du résolveur de Jeton_Design (seam d'unification)

*Pour toute* clé de token absente de la Charte_Design et *pour toute* valeur de repli `fallback`,
`resolveToken(key, fallback)` renvoie exactement `fallback`, **sans jamais lever d'exception** ; et
*pour toute* clé présente, il renvoie la valeur du token correspondante. L'unification des
Valeur_Codee_En_Dur vers ce seam ne peut donc jamais bloquer un écran ni provoquer de crash, même en
cas de clé manquante (montée de version de la charte, divergence mobile/web).

**Validates: Requirements 4.1, 4.2, 4.3**

> Les autres critères d'acceptation (1.1–1.5, 2.1–2.3, 2.7, 3.x, 4.4–4.7, 5.1–5.3, 5.5–5.7, 6.x,
> 7.x, 8.x, 9.x) **ne sont pas** convertis en propriétés : ce sont des contrôles de processus,
> d'état structurel, de configuration ou de rendu UI, couverts par les stratégies décrites
> ci-dessous.

## Error Handling

Le traitement des erreurs intervient à **deux niveaux** : (a) la robustesse **du processus** de
nettoyage, et (b) la mise en conformité **du code de terrain** de l'App_Mobile (Requirement 6).

### Erreurs du processus de nettoyage

| Situation | Réaction | Référence |
|-----------|----------|-----------|
| Typecheck retourne ≠ 0 après un Lot | Corriger (≤ 3 tentatives) sinon rollback au dernier Lot vert | Req. 5.7 |
| Suite_Test régresse (passed < 471, failed > 0, skip ajouté, sortie ≠ 0) | Corriger (≤ 3 tentatives) sinon rollback complet + signalement du Lot | Req. 1.3, 1.4, 8.4 |
| Une modif altère un comportement couvert par un test | Rollback intégral de la modif + indication de la modif rejetée | Req. 2.3 |
| Suppression de Code_Mort casse la suite / ajoute un skip | Rollback complet de la suppression du Lot | Req. 3.7 |
| Retrait de dépendance casse la suite | Restaurer `package.json` + signaler la dépendance fautive | Req. 7.6 |
| `npm test` inexploitable (infra, deps manquantes, interruption) | Suspendre la progression, signaler l'impossibilité de vérifier l'Etat_Reference_Tests, ne pas valider le Lot | Req. 8.7 |
| Confirmation finale : une condition rouge | Ne pas émettre la confirmation ; message d'échec avec condition non satisfaite + valeurs observées | Req. 9.4 |

Le rollback s'appuie sur l'ancre git du dernier Lot validé ; les opérations git destructives
(`reset --hard`, `restore`) sont confinées au périmètre du Lot courant et explicitement signalées
dans le Rapport_Lot.

### Erreurs de terrain dans l'App_Mobile (mise en conformité — Requirement 6)

- **Catch_Silencieux → traitement explicite.** Chaque chemin d'un bloc `catch` du code de
  production réalise au moins une action : journaliser, propager, ou récupérer par une logique
  définie. Aucun `catch {}` vide ne subsiste (Req. 6.1, 6.2). Les `catch {}` volontairement neutres
  déjà présents dans le code de coutures (ex. `sync-engine.ts` : neutralisation d'une exception
  réseau convertie en confirmation « refusée », neutralisation d'un échec de notification) sont
  **conformes** car le chemin réalise une **récupération définie** documentée — ils ne sont pas des
  Catch_Silencieux et ne sont pas modifiés.
- **Message_Erreur_Non_Bloquant.** Sur anomalie réseau ou base (SQLite/Drizzle), l'App_Mobile
  affiche en < 1 s un message **en français**, non bloquant, sans détail technique brut, **sans
  jamais « connexion requise »**, en préservant les données saisies et l'écran courant (offline-first,
  Req. 6.3–6.5). Le modèle de référence est la coquille Maps : `ContextualSnackbar` +
  `snackbar-store` (FR, deux actions, auto-masquage, les autres Region restent interactives),
  réutilisé tel quel pour garantir la parité de comportement (Req. 6.6).

## Testing Strategy

La stratégie est **duale** et adaptée à la nature « processus » de la spec : la **porte de
non-régression** (Suite_Test + Typecheck) est l'oracle principal d'iso-fonctionnalité, complétée par
de l'**analyse statique**, des **tests d'exemple/snapshot** ciblés, et un **petit ensemble de
property tests** protégeant les invariants du domaine.

### Oracle principal : la Suite_Test existante (non régression)

- Commande unique, Windows PowerShell, run once : `npm test` dans `apps/mobile` (`jest --ci`,
  projets `node` + `expo`). Séparateur `;`, jamais `&&`, jamais `--watch`.
- Critère après **chaque** Lot : **104 suites, 471 « passed », 0 « failed », 0 skip ajouté,
  code de sortie 0** (Req. 8.1–8.4). Le verdict par cas doit être **strictement identique** au
  baseline (Req. 2.1). Aucun test n'est supprimé, renommé hors convention, commenté ni skippé pour
  faire passer un Lot (Req. 8.5). Le format `Feature: {spec}, Property {n}` et l'emplacement
  (`*.node.test.ts` / `*.test.tsx`) sont préservés (Req. 8.6).
- Typecheck : `npm run typecheck` (`tsc --noEmit`) → code 0 (Req. 5.3, 5.7) ; `tsconfig` reste
  `strict` (Req. 5.2). Les options `noUnusedLocals`/`noUnusedParameters` déjà actives renforcent la
  détection d'imports inutilisés (Req. 3.3).

### Analyse statique (vérification d'état structurel)

| Axe | Vérification | Couvre |
|-----|--------------|--------|
| Code mort | `npx ts-prune` + recherche de références (statique/dynamique, barils, écrans `app/`) | Req. 3.1, 3.2, 3.4 |
| Tokens | grep des littéraux de style hors `tokens.ts`/`theme.ts`/`token-resolver.ts` ; aucune palette/échelle locale dupliquée | Req. 4.1, 4.4 |
| Typage | recherche des `any` ; classement justifié vs injustifié | Req. 5.1, 5.6 |
| Erreurs | grep/AST : zéro `catch` vide, chaque `catch` a une action | Req. 6.1, 6.2 |
| Dépendances | `npx depcheck` + usage réel ; versions exactes (sans `^`/`~`) ; protégées présentes | Req. 7.1, 7.3, 7.4 |

### Tests d'exemple et de composant (snapshot)

- **Unification de tokens (Req. 4.2, 4.3, 4.5)** : pour les composants modifiés, vérifier par
  rendu/snapshot que l'apparence est **inchangée**, et que le jeton résolu égale la valeur littérale
  d'origine. Une valeur sans jeton correspondant est conservée et figure dans le Rapport_Lot.
- **Traitement d'erreur de terrain (Req. 6.3–6.6)** : tests de composant déclenchant une anomalie
  réseau/BD simulée → snackbar FR affichée, **absence** de « connexion requise », autres Region
  pressables, état de saisie et navigation préservés. Réutilise le modèle Maps existant.
- **Scénarios de processus (Req. 1.4, 8.7, 9.4)** : scénarios documentés (3 échecs → rollback ;
  infra de test inexploitable → suspension ; condition finale rouge → pas de confirmation).

### Property-based tests (fast-check v4, ≥ 100 itérations)

Trois propriétés (voir § Correctness Properties), implémentées chacune par **un seul** test de
propriété, taguées et exécutées avec `fc.assert(prop, { numRuns: 100 })` minimum :

| Propriété | Emplacement | Tag |
|-----------|-------------|-----|
| Property 1 — Validateurs OHADA (bornes + distinction) | `src/domain/*.node.test.ts` (ex. `money.property.test.ts` existant) | `// Feature: mobile-code-cleanup, Property 1: ...` |
| Property 2 — Arithmétique non signée + format | `src/domain/*.node.test.ts` | `// Feature: mobile-code-cleanup, Property 2: ...` |
| Property 3 — Robustesse `resolveToken` | `src/presentation/token-resolver.node.test.ts` (existant) | `// Feature: mobile-code-cleanup, Property 3: ...` |

- Bibliothèque : **fast-check** (déjà en `devDependencies`, épinglée `4.8.0`) — ne jamais
  réimplémenter de moteur PBT.
- Générateurs : `fc.double()`/`fc.integer()` (entiers, flottants, négatifs, hors plage, `NaN`,
  `Infinity`) pour Property 1 ; `Money` valides (entier `0..MAX` + devise ISO connue) et `qty`
  entière pour Property 2 ; clés pointées absentes/présentes + repli arbitraire pour Property 3.
- Ces tests **complètent** (sans les remplacer) les tests d'invariants OHADA déjà présents
  (`money.property.test.ts`, `add-money.property.test.ts`) et la suite existante, qui restent
  l'oracle d'iso-fonctionnalité.

### Sécurité et conformité (steering)

- Aucune requête SQL concaténée : l'API `Transaction` (paramétrée par construction) reste la seule
  voie d'accès ; le nettoyage ne doit pas introduire de concaténation (security.md, Req. 3.7 de
  `mobile-expo-rewrite`).
- Aucun secret exposé ; SQLCipher exige un build natif (les tests de la couche `data` utilisent
  `InMemoryLocalDatabase`/sql.js, hors appareil).
- Offline-first préservé : aucun message « connexion requise », état utilisateur jamais perdu.
