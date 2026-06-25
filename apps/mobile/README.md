# apps/mobile — Application mobile OpaysBiz (réécriture Expo / React Native)

> **Statut** : ce dossier est **vidé du code Flutter historique** et **prêt pour la réécriture
> Expo** (voir la spec `.kiro/specs/mobile-expo-rewrite`). OpaysBiz abandonne officiellement
> **Flutter/Dart** au profit de **React Native sur le framework Expo**. Le code Flutter n'a
> **pas été supprimé** : il a été **archivé** (voir ci-dessous).

Seule l'application mobile est concernée par cette migration. Le backend (NestJS), les
microservices IA (Python/FastAPI) et le web (Next.js) ne sont pas modifiés. Les contrats
partagés du monorepo (`packages/shared-types`) sont **préservés sans aucune modification** et
seront réutilisés tels quels par la nouvelle application Expo (Req. 1.4).

---

## Archivage du code Flutter historique (Req. 1)

### Décision : ARCHIVÉ (déplacé), pas supprimé

Le `Code_Flutter_Historique` **n'était pas intégralement récupérable via une référence git
vérifiable** au moment de la migration :

- Le dépôt contenait **30 fichiers suivis modifiés non commités** et **139 fichiers/dossiers
  non suivis** sous `apps/mobile`.
- **Aucun tag git** n'existait pour figer cet état.
- Le dernier commit ne capturait donc **pas** l'intégralité du travail présent dans l'arbre de
  travail.

Conformément à l'exigence **1.2**, le code Flutter a donc été **conservé dans l'emplacement
d'archive dédié `apps/mobile-flutter-archive`** plutôt que supprimé. L'intégralité du contenu
de l'ancien `apps/mobile` (sources `lib/` — 213 fichiers `.dart`, tests `test/` — 123 fichiers
`.dart`, `integration_test/`, `web/`, `pubspec.yaml`, `pubspec.lock`, `analysis_options.yaml`,
`.metadata`, et les dossiers générés `.dart_tool/`, `build/`, `.idea/`) a été déplacée vers
`apps/mobile-flutter-archive`.

### Référence git vérifiable

| Élément | Valeur |
|---------|--------|
| Branche | `main` |
| Commit HEAD au moment de l'archivage | `52bb60af2364c13dcf0099b65c75b6ab791dd102` |
| Tag dédié | _aucun_ (aucun tag git présent dans le dépôt) |
| Couverture de la référence git | **Partielle** — 30 fichiers modifiés non commités + 139 fichiers non suivis n'étaient pas inclus dans ce commit |
| Conséquence | Archivage physique requis (Req. 1.2) car la référence git ne garantit pas la récupération intégrale |

> L'historique antérieur reste consultable via `git log` à partir du commit
> `52bb60af2364c13dcf0099b65c75b6ab791dd102`. L'état exact et complet de l'arbre de travail au
> moment de la migration (y compris les modifications non commitées) est préservé dans
> `apps/mobile-flutter-archive`.

### Emplacement de l'archive

```
apps/mobile-flutter-archive/   # Code Flutter/Dart historique complet (source de référence)
```

---

## Statut d'archive des specs Flutter historiques (Req. 1.3)

Les trois specs fonctionnelles Flutter deviennent des **archives historiques**. Leur logique
métier est **réimplémentée** sur la pile Expo par la spec `mobile-expo-rewrite`.

| Spec historique | Emplacement | Statut d'archive |
|-----------------|-------------|------------------|
| `mobile-merchant-suite` | `.kiro/specs/mobile-merchant-suite` | **archivé** |
| `mobile-voice-first-ui` | `.kiro/specs/mobile-voice-first-ui` | **archivé** |
| `mobile-ux-terrain-v2` | `.kiro/specs/mobile-ux-terrain-v2` | **archivé** |

> Statut parmi { retiré, archivé }. Les trois specs sont **archivées** (conservées comme
> référence historique), cohérent avec l'archivage du code correspondant dans
> `apps/mobile-flutter-archive`.

---

## Contrats partagés préservés (Req. 1.4)

`packages/shared-types` (DTO / types / contrats OpenAPI partagés avec le backend NestJS) est
**inchangé**. La nouvelle application Expo **importera ces types partagés** sans copie locale ni
redéfinition (cf. Req. 2.5 de `mobile-expo-rewrite`).

---

## Phase B — Initialisation Expo (tâche 2.1 réalisée)

Le projet Expo / React Native est initialisé dans ce dossier. Détails de l'initialisation :

### Pile et versions épinglées (Req. 2.1)

Le SDK Expo est **épinglé à une version stable exacte** (aucune plage `^`/`~`) :

| Paquet | Version épinglée |
|--------|------------------|
| `expo` | **56.0.12** (SDK 56 stable) |
| `expo-router` | 56.2.11 |
| `expo-constants` | 56.0.18 |
| `expo-linking` | 56.0.14 |
| `expo-splash-screen` | 56.0.10 |
| `expo-status-bar` | 56.0.4 |
| `expo-system-ui` | 56.0.5 |
| `react` / `react-dom` | 19.2.3 |
| `react-native` | 0.85.3 |
| `react-native-safe-area-context` | 5.7.0 |
| `react-native-screens` | 4.25.2 |
| `react-native-web` | 0.21.0 |
| `typescript` (dev) | 6.0.3 |
| `@types/react` (dev) | 19.2.2 |

> Toutes les versions sont **exactes** dans `package.json` (pas de `^` ni `~`) afin de garantir
> des builds reproductibles.

### Navigation — Expo Router unique source de routes (Req. 2.2)

`expo-router` est l'**unique** source de définition des routes : la navigation est dérivée
exclusivement de l'arborescence de fichiers sous `app/`.

```
app/
  _layout.tsx   # Stack racine (SafeAreaProvider + StatusBar)
  index.tsx     # Route "/" (écran d'accueil d'amorçage)
```

Le point d'entrée applicatif est `expo-router/entry` (champ `main` de `package.json`). Aucune
table de routes impérative n'existe ailleurs. `experiments.typedRoutes` est activé dans
`app.json` pour des routes typées.

### TypeScript strict — le build échoue sur toute erreur de type (Req. 2.3, 2.4)

`tsconfig.json` étend `expo/tsconfig.base` et active `strict: true` ainsi que des options
strictes supplémentaires (`noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`,
`noImplicitReturns`, `noFallthroughCasesInSwitch`, etc.).

La vérification de type est exposée via les scripts npm :

```bash
npm run typecheck    # tsc --noEmit
npm run build:check  # tsc --noEmit (porte de validation de build)
```

`tsc --noEmit` renvoie un **code de sortie non nul** dès qu'au moins une erreur de type est
présente, ce qui fait **échouer la validation de build** (Req. 2.4). Vérifié : l'injection d'une
affectation `const probe: number = 'x'` produit `error TS2322` et un code de sortie `2` ; le
retrait du fichier rétablit un build vert (code `0`).

### Réutilisation de `packages/shared-types` sans copie locale (Req. 2.5)

Les types/DTO partagés sont consommés via la **dépendance workspace** `@opaysbiz/shared-types`
(déclarée dans `dependencies` de `apps/mobile/package.json`, résolue par les workspaces npm —
`apps/mobile` a été ajouté au tableau `workspaces` racine). Un alias de chemin TypeScript est
configuré dans `tsconfig.json` :

```jsonc
"paths": {
  "@opaysbiz/shared-types": ["../../packages/shared-types"],
  "@opaysbiz/shared-types/*": ["../../packages/shared-types/*"]
}
```

Aucune copie locale ni redéfinition des contrats n'est effectuée ; `packages/shared-types`
reste **inchangé** (Req. 1.4). Les écrans et la couche data importeront ces types via
`import { ... } from '@opaysbiz/shared-types'` au fur et à mesure que les contrats y seront
publiés.

### Monorepo (npm workspaces)

`metro.config.js` est configuré pour le monorepo : Metro surveille la racine du dépôt et résout
les modules hoistés à la racine (`<root>/node_modules`) ainsi que ceux locaux à l'app.

## EAS Build & EAS Update (tâche 2.2 réalisée — Req. 2.6, 2.7)

La configuration `eas.json` définit les profils de build et les canaux de mise à jour OTA.
La CLI est **épinglée** : `eas-cli@20.3.0` est déclarée en `devDependencies` et `eas.json`
impose `cli.version: ">=20.3.0"`.

### Profils EAS Build (Req. 2.6)

| Profil | `developmentClient` | `distribution` | Artefact Android | Canal EAS Update lié |
|--------|---------------------|----------------|------------------|----------------------|
| `development` | `true` | `internal` | **APK** installable (`android.buildType: "apk"`) | `development` |
| `production` | `false` | `internal` | **APK** installable (`android.buildType: "apk"`) | `production` |

> Le profil `production` produit un **`.apk` directement installable** (sideloading), adapté au
> contexte de distribution terrain RDC. Pour une publication Google Play Store, remplacer
> `"buildType": "apk"` par `"buildType": "app-bundle"` (artefact `.aab`) dans le profil
> `production` — les deux sont des artefacts Android installables conformes à la Req. 2.6.
> `cli.appVersionSource` est réglé sur `"local"` : les versions sont dérivées de `app.json`
> (`version` + `android.versionCode`), sans dépendance au serveur EAS.

### Canaux EAS Update liés aux profils (Req. 2.7)

Chaque profil de build déclare un `channel` qui lie les mises à jour OTA au binaire
correspondant :

- profil `development` → canal **`development`**
- profil `production` → canal **`production`**

La politique `runtimeVersion` est `appVersion` (déclarée dans `app.json`) : une mise à jour OTA
n'est livrée qu'aux binaires partageant la même version applicative, évitant les incompatibilités
natif/JS. L'URL des mises à jour est `expo.updates.url` dans `app.json`.

### Scripts npm

```bash
npm run build:dev    # eas build --profile development --platform android
npm run build:prod   # eas build --profile production --platform android
npm run update:dev   # eas update --channel development
npm run update:prod  # eas update --channel production
```

### ⚠️ Placeholders à finaliser par un humain (login / network requis)

Les valeurs suivantes sont des **placeholders** et **doivent être remplacées** une fois le
projet EAS créé. Elles nécessitent une **authentification Expo** et un accès réseau, donc ne
peuvent pas être générées hors ligne :

| Emplacement | Clé | Valeur placeholder | Comment finaliser |
|-------------|-----|--------------------|-------------------|
| `app.json` | `expo.extra.eas.projectId` | `00000000-0000-0000-0000-000000000000` | `eas init` (crée le projet et renseigne l'ID) |
| `app.json` | `expo.updates.url` | `https://u.expo.dev/00000000-...` | renseigné automatiquement par `eas update:configure` |

Étapes humaines restantes (à exécuter en local, **non automatisables par l'agent**) :

1. `eas login` — authentification au compte Expo de l'organisation OpaysBiz.
2. `eas init` — crée/lie le projet EAS et écrit le vrai `projectId` dans `app.json`.
3. `eas update:configure` — finalise l'URL OTA (`expo.updates.url`).
4. `npm run build:dev` puis `npm run build:prod` — premiers builds Android (cloud EAS).

> Tant que ces étapes ne sont pas faites, `eas config` / `eas build` répondront
> « An Expo user account is required to proceed » : c'est attendu, la configuration locale
> (`eas.json` + `app.json`) est complète et valide.

### Reste à faire dans la Phase B

- Build natif personnalisé requis pour SQLCipher (Phase C) ; `expo start` / `expo run:android`
  ne sont pas lancés en commande bloquante par l'agent (cf. steering).

---

## Phase B — Outillage de test (tâche 2.3 réalisée)

L'outillage de test est intégré (Req. 2.8, 2.9, 2.10) : **Jest** (preset `jest-expo`) +
**React Native Testing Library** pour les tests unitaires/composants, et **fast-check** pour les
tests basés sur les propriétés (PBT).

### Versions épinglées (exactes, pas de plage)

| Paquet (devDependency) | Version | Rôle |
|------------------------|---------|------|
| `jest` | **29.7.0** | Lanceur de tests (runtime jest 29, aligné `jest-expo` 56) |
| `jest-expo` | **56.0.5** | Preset Jest compatible Expo SDK 56 (transform, env RN) |
| `@testing-library/react-native` | **13.2.2** | Rendu & requêtes de composants RN (aligné jest 29, React 19) |
| `@testing-library/jest-native` | **5.4.3** | Matchers additionnels (déprécié mais conservé selon la pile de conception) |
| `fast-check` | **4.8.0** | Tests basés sur les propriétés (PBT) |
| `react-test-renderer` | **19.2.3** | Renderer requis par RNTL, aligné sur `react` 19.2.3 |
| `babel-preset-expo` | **56.0.15** | Transform Babel des tests `.ts/.tsx` (via `jest-expo`) |
| `@types/jest` | **29.5.14** | Types des globals Jest |

> RNTL **13.2.2** est retenu plutôt que la 14.x : la 14.x tire `pretty-format`/`jest-matcher-utils`
> en version 30, incompatible avec le runtime **jest 29** de `jest-expo@56` (le rendu renvoyait
> alors un objet sans fonctions de requête). La 13.2.x est la dernière ligne alignée sur jest 29 et
> prend en charge React 19 via `react-test-renderer@19`.

### Configuration Jest (`package.json` → champ `jest`)

- `preset: "jest-expo"` : transform TS/TSX (babel-preset-expo) + environnement React Native.
- `modulePaths: ["<rootDir>/node_modules/expo/node_modules"]` : dans ce monorepo npm, certaines
  dépendances transitives d'`expo` (`expo-modules-core`, `expo-asset`, …) sont **imbriquées** sous
  `expo/node_modules` (conflit de version `react-native-worklets` à la racine empêchant le
  hoisting). Ce chemin additionnel permet à `jest-expo` de les résoudre **sans** épingler de
  versions transitives.
- `setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"]` : matchers RNTL + documentation de la
  convention PBT.
- `testPathIgnorePatterns` : exclut `node_modules`, `.expo`, et `apps/mobile-flutter-archive`.

### Mode « run once » et code de sortie (Req. 2.8, 2.9)

Le script `npm test` exécute **`jest --ci`** : aucune surveillance (watch), la suite s'exécute
une seule fois et renvoie un **code de sortie** câblé — **0** si tous les tests réussissent,
**≠ 0** (1) si au moins un test échoue. Vérifié :

- suite verte ⇒ code de sortie **0** ;
- une assertion délibérément fausse (`expect(1 + 1).toBe(3)`) ⇒ code de sortie **1**
  (puis rétablie).

```bash
npm test --workspace @opaysbiz/mobile            # jest --ci (run once)
npm run test:coverage --workspace @opaysbiz/mobile
```

### Convention des tests basés sur les propriétés (fast-check)

Les **59 propriétés de conception** (Property 1 à 59) seront implémentées dans des tâches
ultérieures, **pas ici**. Conventions à respecter (voir `design.md` § Testing Strategy et
`jest.setup.ts`) :

- **Minimum 100 itérations** par propriété : `fc.assert(prop, { numRuns: 100 })`.
- **Une seule** fonction de test par propriété numérotée.
- **Commentaire de traçabilité** sur chaque test de propriété :
  `// Feature: mobile-expo-rewrite, Property {numéro}: {texte de la propriété}`.
- Couche `domain` (pure) testée directement ; couche `data` testée avec un `LocalDatabase` en
  mémoire et des providers réseau mockés.

### Test smoke d'outillage

`__tests__/toolchain.smoke.test.tsx` prouve uniquement que la chaîne fonctionne (Jest + transform
TSX, rendu RNTL, propriété fast-check ≥ 100 itérations, code de sortie). Il n'implémente aucune
propriété de conception.

---

## Phase C — Base locale chiffrée `LocalDatabase` (tâche 4.1 réalisée — Req. 3.1, 3.2, 3.7)

La persistance offline-first repose sur l'abstraction **`LocalDatabase`** (`src/data/`), conçue
pour que le moteur SQLite reste **interchangeable** sans toucher au métier.

### Interface (seam cross-moteur)

```typescript
interface LocalDatabase {
  open(encryptionKey: string): Promise<void>;                 // applique la clé + migrations
  transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T>; // atomique (COMMIT/ROLLBACK)
  close(): Promise<void>;
}

interface Transaction {                 // toutes les méthodes sont PARAMÉTRÉES (Req. 3.7)
  run(query: ParameterizedQuery): Promise<SqlRunResult>;
  all<T>(query: ParameterizedQuery): Promise<T[]>;
  get<T>(query: ParameterizedQuery): Promise<T | null>;
}
interface ParameterizedQuery { sql: string; params?: readonly SqlBindValue[]; }
```

- **SQL paramétré par construction (Req. 3.7)** : `Transaction` sépare toujours le texte SQL
  (placeholders `?`) des valeurs (liées séparément). Il est structurellement impossible de
  concaténer une valeur dans le texte SQL via cette API. Drizzle ORM (poignée typée exposée par
  chaque moteur) génère lui aussi exclusivement des requêtes liées par paramètres.
- **Atomicité (Req. 3.4/3.5)** : `transaction<T>` valide (COMMIT) si le travail réussit, et annule
  intégralement (ROLLBACK) à la moindre exception — aucune donnée partielle.
- **Clé de chiffrement** : 256 bits attendus en **hexadécimal strict (64 caractères)**, validés
  par `assertValidEncryptionKey`. La clé provient de `SecureTokenStore.getOrCreateDbKey()`
  (tâche 4.2), qui produit exactement 32 octets aléatoires → 64 hex.

### Deux implémentations de la même interface

| Implémentation | Fichier | Moteur | Usage |
|----------------|---------|--------|-------|
| `ExpoSqliteLocalDatabase` | `src/data/expo-sqlite-database.ts` | **expo-sqlite + SQLCipher + Drizzle** | Production (appareil) |
| `InMemoryLocalDatabase` | `src/data/in-memory-database.ts` | **sql.js (SQLite WASM) + Drizzle** | Tests (couche `data` en mémoire) |

Les tables d'entités métier ne sont **pas** encore créées : `schema.ts` (source typée Drizzle) +
`migrations.ts` (runner DDL idempotent, agnostique du moteur) câblent le **mécanisme de
migration** avec une migration initiale `0000_init` (table `local_db_meta`). Les entités
(produits, ventes, File_Sync, File_OCR, audit, …) seront ajoutées comme **nouvelles** migrations
par les tâches 5.x / 6.x / 13.x (append-only, ne jamais éditer une migration publiée).

### ⚠️ Contrainte SQLCipher — build natif obligatoire

`expo-sqlite` **n'active pas SQLCipher** dans Expo Go ni le runtime managé standard. Le
chiffrement au repos (Req. 3.2, `PRAGMA key`) exige un **build natif personnalisé** :

- **Expo Dev Client** (`expo-dev-client`) ou **EAS Build**, avec SQLCipher activé (option
  `useSQLCipher` du plugin `expo-sqlite` dans `app.json`, à renseigner lors de la prochaine
  tâche d'intégration native).
- Conséquence : `ExpoSqliteLocalDatabase` **ne s'exécute pas dans Jest/Node**. C'est pourquoi la
  couche `data` est testée avec `InMemoryLocalDatabase` (sql.js — vrai moteur SQLite compilé en
  WebAssembly, **100 % JavaScript, sans binding natif**), conformément à la stratégie de test de
  `design.md`. Aucun simulacre : ce sont de vraies requêtes paramétrées et de vraies transactions.
- `sql.js` charge un binaire `.wasm` : `InMemoryLocalDatabase` accepte une fabrique `initSqlJs`
  et une `config` injectables pour localiser le `.wasm` selon l'environnement Jest (câblage fin
  réalisé par les tâches de test 4.3 / 5.x).

### Dépendances ajoutées (versions exactes épinglées)

| Paquet | Version | Rôle |
|--------|---------|------|
| `expo-sqlite` (dep) | **56.0.5** | Moteur SQLite Expo (SDK 56) + support SQLCipher en build natif |
| `drizzle-orm` (dep) | **0.45.2** | ORM typé, requêtes **paramétrées** + migrations |
| `drizzle-kit` (dev) | **0.31.10** | Génération de migrations (aide à la rédaction) — `npm run db:generate` |
| `sql.js` (dev) | **1.14.1** | SQLite WASM pour le moteur en mémoire des tests |
| `@types/sql.js` (dev) | **1.4.11** | Types de `sql.js` |

> **Note monorepo / `db:generate`** : `drizzle-orm` est installé sous `apps/mobile` (non hoisté),
> alors que `drizzle-kit` est hoisté à la racine ; `drizzle-kit generate` peut donc échouer à
> résoudre `drizzle-orm` (« Please install latest version of drizzle-orm »). Le **mécanisme de
> migration à l'exécution** ne dépend PAS de drizzle-kit : il est porté par `migrations.ts`
> (runner agnostique). `db:generate` reste fourni comme aide optionnelle à la rédaction de diffs
> SQL une fois la résolution monorepo ajustée.

---

## Prochaines étapes (spec `mobile-expo-rewrite`)

1. **Phase C — Socle offline-first** : `LocalDatabase` chiffrée (expo-sqlite + SQLCipher +
   Drizzle), repositories isolés multi-tenant, `File_Sync`, moteur de sync, `expo-secure-store`,
   auth/OTP, RBAC 7 rôles, gating d'abonnement.
2. **Phase D — Fonctionnalités cœur** : POS tactile/vocal, factures + WhatsApp, clients, crédits,
   RAG, OCR de stock.
3. **Phase E — UX Terrain V2 & nouveautés** : charte visuelle unifiée, tableaux de bord
   adaptatifs, prix négocié, dépenses, approvisionnement, Voice Gatekeeper, NLU local.
