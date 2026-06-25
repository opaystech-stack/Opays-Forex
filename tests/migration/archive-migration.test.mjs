// Tests d'exemple — migration / archivage Flutter → Expo (spec mobile-expo-rewrite, tâche 1.2)
//
// Couvre les critères d'acceptation de l'exigence 1 (Archivage du code Flutter historique) :
//   - 1.1 / 1.2 : décision retiré|archivé documentée + emplacement d'archive non destructif
//   - 1.3 : statut d'archive des trois specs historiques consigné dans apps/mobile/README.md
//   - 1.4 : packages/shared-types préservé sans modification
//   - 1.5 : en cas d'échec du retrait/archivage, restauration de l'état antérieur SANS
//           suppression partielle
//
// Outillage : ces tests utilisent le lanceur intégré `node:test` (Node >= 18) afin d'être
// exécutables IMMÉDIATEMENT, avant l'initialisation de l'outillage Expo/Jest (tâche 2.3).
// Le code de sortie est non nul si au moins un test échoue (cf. exigence 2.9).
// Exécution : `node --test tests/migration/` (ou `npm run test:migration`).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { nonDestructiveArchive } from './non-destructive-archive.mjs';
import {
  makeTempTree,
  listFilesRecursive,
  cleanupTemp,
} from './helpers.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const MOBILE_README = path.join(REPO_ROOT, 'apps', 'mobile', 'README.md');
const ARCHIVE_DIR = path.join(REPO_ROOT, 'apps', 'mobile-flutter-archive');
const SHARED_TYPES_DIR = path.join(REPO_ROOT, 'packages', 'shared-types');

const HISTORICAL_SPECS = [
  'mobile-merchant-suite',
  'mobile-voice-first-ui',
  'mobile-ux-terrain-v2',
];

// ---------------------------------------------------------------------------
// Exigence 1.1 / 1.2 / 1.3 — Documentation de la migration dans apps/mobile/README.md
// ---------------------------------------------------------------------------

test('apps/mobile/README.md existe et documente la migration', () => {
  assert.ok(existsSync(MOBILE_README), 'apps/mobile/README.md doit exister');
  const readme = readFileSync(MOBILE_README, 'utf8');
  assert.ok(readme.trim().length > 0, 'le README ne doit pas être vide');
});

test('le README consigne une référence git vérifiable (SHA de commit)', () => {
  const readme = readFileSync(MOBILE_README, 'utf8');
  // Une référence git vérifiable : un SHA de commit (40 hex) ou un tag explicitement nommé.
  const hasCommitSha = /\b[0-9a-f]{40}\b/.test(readme);
  const mentionsGitRef = /\bcommit\b|\bSHA\b|\btag\b|\bbranche\b/i.test(readme);
  assert.ok(
    hasCommitSha,
    'le README doit consigner le SHA de commit du Code_Flutter_Historique (réf. git vérifiable)',
  );
  assert.ok(
    mentionsGitRef,
    'le README doit décrire la nature de la référence git (commit/tag/branche)',
  );
});

test('le README documente la décision d\'archive parmi { retiré, archivé }', () => {
  const readme = readFileSync(MOBILE_README, 'utf8').toLowerCase();
  const mentionsRemoved = readme.includes('retiré') || readme.includes('retire');
  const mentionsArchived = readme.includes('archivé') || readme.includes('archive');
  assert.ok(
    mentionsRemoved || mentionsArchived,
    'le README doit indiquer un statut parmi { retiré, archivé }',
  );
});

test('le README consigne le statut d\'archive des trois specs historiques', () => {
  const readme = readFileSync(MOBILE_README, 'utf8');
  for (const spec of HISTORICAL_SPECS) {
    assert.ok(
      readme.includes(spec),
      `le README doit référencer la spec historique « ${spec} »`,
    );
  }
});

test('chaque spec historique se voit attribuer un statut { retiré | archivé }', () => {
  const readme = readFileSync(MOBILE_README, 'utf8');
  const lines = readme.split('\n');
  for (const spec of HISTORICAL_SPECS) {
    // La ligne (ou son entrée de tableau) mentionnant la spec doit porter un statut.
    const line = lines.find((l) => l.includes(spec));
    assert.ok(line, `ligne de statut absente pour « ${spec} »`);
    const lc = line.toLowerCase();
    const hasStatus =
      lc.includes('retiré') ||
      lc.includes('retire') ||
      lc.includes('archivé') ||
      lc.includes('archive');
    assert.ok(
      hasStatus,
      `la spec « ${spec} » doit avoir un statut { retiré | archivé } sur sa ligne`,
    );
  }
});

// ---------------------------------------------------------------------------
// Exigence 1.2 — Cohérence : si « archivé », l'archive physique existe et n'est pas vide
// ---------------------------------------------------------------------------

test('si la décision est « archivé », apps/mobile-flutter-archive existe et contient du code', () => {
  const readme = readFileSync(MOBILE_README, 'utf8').toLowerCase();
  const decidedArchive =
    readme.includes('mobile-flutter-archive') &&
    (readme.includes('archivé') || readme.includes('archive'));

  if (!decidedArchive) {
    // Décision « retiré » : rien à vérifier côté archive physique ici.
    return;
  }

  assert.ok(existsSync(ARCHIVE_DIR), 'apps/mobile-flutter-archive doit exister');
  const files = listFilesRecursive(ARCHIVE_DIR);
  assert.ok(files.length > 0, 'l\'archive ne doit pas être vide (préservation du code)');
  // Un projet Flutter archivé doit conserver son manifeste pubspec.yaml.
  assert.ok(
    files.some((f) => f.endsWith('pubspec.yaml')),
    'l\'archive Flutter doit conserver pubspec.yaml',
  );
});

test('apps/mobile est prêt pour la réécriture Expo (pas de code Flutter résiduel)', () => {
  // Le dossier apps/mobile ne doit plus contenir de sources Dart ni de manifeste Flutter.
  const mobileDir = path.join(REPO_ROOT, 'apps', 'mobile');
  const files = listFilesRecursive(mobileDir);
  const residualFlutter = files.filter(
    (f) => f.endsWith('.dart') || f.endsWith('pubspec.yaml'),
  );
  assert.deepEqual(
    residualFlutter,
    [],
    `aucun fichier Flutter ne doit subsister dans apps/mobile : ${residualFlutter.join(', ')}`,
  );
});

// ---------------------------------------------------------------------------
// Exigence 1.4 — packages/shared-types préservé sans modification
// ---------------------------------------------------------------------------

test('packages/shared-types existe et conserve ses fichiers contractuels', () => {
  assert.ok(existsSync(SHARED_TYPES_DIR), 'packages/shared-types doit exister');
  const pkg = path.join(SHARED_TYPES_DIR, 'package.json');
  assert.ok(existsSync(pkg), 'packages/shared-types/package.json doit être présent');
});

test('le nom du paquet shared-types est inchangé (@opaysbiz/shared-types)', () => {
  const pkg = JSON.parse(
    readFileSync(path.join(SHARED_TYPES_DIR, 'package.json'), 'utf8'),
  );
  assert.equal(
    pkg.name,
    '@opaysbiz/shared-types',
    'le nom du paquet partagé ne doit pas avoir été modifié par la migration',
  );
});

test('shared-types reste référencé comme workspace racine (préservation du contrat)', () => {
  const rootPkg = JSON.parse(
    readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'),
  );
  assert.ok(
    Array.isArray(rootPkg.workspaces) &&
      rootPkg.workspaces.includes('packages/shared-types'),
    'packages/shared-types doit rester déclaré dans les workspaces racine',
  );
});

// ---------------------------------------------------------------------------
// Exigence 1.5 — Échec de retrait/archivage : restauration SANS suppression partielle
// ---------------------------------------------------------------------------

test('archivage réussi : la source est déplacée intégralement vers l\'archive', () => {
  const { root, srcDir, archiveDir } = makeTempTree();
  try {
    const before = listFilesRecursive(srcDir);
    assert.ok(before.length >= 3, 'le fixture doit contenir plusieurs fichiers');

    nonDestructiveArchive(srcDir, archiveDir);

    // Source retirée, archive complète.
    assert.equal(existsSync(srcDir), false, 'la source doit être retirée après succès');
    const archived = listFilesRecursive(archiveDir);
    assert.deepEqual(
      archived.sort(),
      before.sort(),
      'tous les fichiers doivent se retrouver dans l\'archive',
    );
  } finally {
    cleanupTemp(root);
  }
});

test('échec d\'archivage : la source est restaurée intégralement, sans suppression partielle', () => {
  const { root, srcDir, archiveDir } = makeTempTree();
  try {
    const before = listFilesRecursive(srcDir).sort();

    // On injecte un échec en plein milieu de l'opération d'archivage.
    const failOn = before[Math.floor(before.length / 2)];
    assert.throws(
      () => nonDestructiveArchive(srcDir, archiveDir, { failOnFile: failOn }),
      /Echec simulé/,
      'l\'opération doit signaler la cause de l\'échec',
    );

    // 1) La source est conservée dans son état antérieur (aucun fichier manquant).
    assert.equal(existsSync(srcDir), true, 'la source ne doit pas être supprimée');
    const after = listFilesRecursive(srcDir).sort();
    assert.deepEqual(
      after,
      before,
      'aucun fichier source ne doit manquer (pas de suppression partielle)',
    );

    // 2) Aucune archive partielle ne subsiste (rollback complet).
    const archiveResidual = existsSync(archiveDir)
      ? listFilesRecursive(archiveDir)
      : [];
    assert.deepEqual(
      archiveResidual,
      [],
      'aucune archive partielle ne doit subsister après rollback',
    );
  } finally {
    cleanupTemp(root);
  }
});

test('échec d\'archivage : le contenu des fichiers source est intact après restauration', () => {
  const { root, srcDir, archiveDir } = makeTempTree();
  try {
    const sample = listFilesRecursive(srcDir)[0];
    const sampleAbs = path.join(srcDir, sample);
    const originalContent = readFileSync(sampleAbs, 'utf8');

    assert.throws(() =>
      nonDestructiveArchive(srcDir, archiveDir, { failOnFile: sample }),
    );

    assert.equal(
      readFileSync(sampleAbs, 'utf8'),
      originalContent,
      'le contenu des fichiers source doit rester inchangé après un échec',
    );
  } finally {
    cleanupTemp(root);
  }
});
