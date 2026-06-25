# tests/migration — Tests d'exemple de migration/archivage Flutter → Expo

Tests d'exemple (smoke) de la **tâche 1.2** de la spec `mobile-expo-rewrite`. Ils valident le
résultat de l'archivage non destructif du code Flutter historique (exigence 1).

## Pourquoi un lanceur Node intégré (et pas Jest) ?

L'outillage de test Expo (Jest + React Native Testing Library + fast-check) n'est **pas encore
installé** : il est mis en place à la **tâche 2.3** (Phase B). Pour pouvoir vérifier l'archivage
dès maintenant, ces tests utilisent le lanceur intégré **`node:test`** (Node ≥ 18), sans aucune
dépendance. Ils restent autonomes et exécutables tout au long de la migration.

## Exécution

```bash
npm run test:migration
# ou directement :
node --test "tests/migration/*.test.mjs"
```

Le processus retourne un **code de sortie non nul** si au moins un test échoue (cohérent avec
l'exigence 2.9), ce qui permet l'intégration en CI/CD.

## Couverture (exigence 1)

| Fichier | Rôle |
|---------|------|
| `archive-migration.test.mjs` | Cas de test |
| `non-destructive-archive.mjs` | Implémentation de référence de l'archivage « tout ou rien » (Req. 1.5) |
| `helpers.mjs` | Fixtures temporaires + listing déterministe de fichiers |

Critères vérifiés :

- **1.1 / 1.2** — `apps/mobile/README.md` consigne une référence git vérifiable (SHA de commit) et
  une décision d'archive parmi { retiré, archivé } ; si « archivé », `apps/mobile-flutter-archive`
  existe et conserve le code (dont `pubspec.yaml`) ; `apps/mobile` est prêt pour Expo (aucun
  fichier `.dart`/`pubspec.yaml` résiduel).
- **1.3** — Le statut d'archive des trois specs historiques (`mobile-merchant-suite`,
  `mobile-voice-first-ui`, `mobile-ux-terrain-v2`) est consigné, chacune portant un statut
  { retiré | archivé }.
- **1.4** — `packages/shared-types` est préservé (présence des fichiers, nom de paquet
  `@opaysbiz/shared-types` inchangé, toujours déclaré dans les workspaces racine).
- **1.5** — Sur **échec** d'archivage simulé : la source est **restaurée intégralement**, sans
  suppression partielle ; aucune archive partielle ne subsiste ; le contenu des fichiers reste
  intact ; la cause de l'échec est signalée par une exception.

## Migration vers Jest (après la tâche 2.3)

La logique est volontairement neutre vis-à-vis du framework. Une fois Jest disponible, ces tests
peuvent être adaptés en remplaçant les imports `node:test`/`node:assert` par l'API Jest
(`describe`/`test`/`expect`), sans changer les assertions métier ni l'implémentation de référence
`non-destructive-archive.mjs`.
