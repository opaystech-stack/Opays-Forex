// Implémentation de référence d'un archivage NON DESTRUCTIF (spec mobile-expo-rewrite, Req. 1.5).
//
// Modélise la garantie exigée : l'archivage (ou le retrait) du Code_Flutter_Historique est une
// opération « tout ou rien ». La source n'est retirée qu'APRÈS que l'archive complète a été
// constituée avec succès. Si une étape échoue :
//   - l'archive partielle est annulée (rollback) ;
//   - la source est conservée dans son état antérieur, sans suppression partielle ;
//   - la cause de l'échec est signalée (exception).
//
// Cette implémentation sert de spécification exécutable testée par archive-migration.test.mjs ;
// elle pourra guider tout futur script d'automatisation de migration.

import {
  mkdirSync,
  copyFileSync,
  rmSync,
  existsSync,
  readdirSync,
  statSync,
} from 'node:fs';
import path from 'node:path';

function listFiles(dir) {
  const out = [];
  function walk(current, rel) {
    for (const name of readdirSync(current)) {
      const abs = path.join(current, name);
      const relPath = rel ? `${rel}/${name}` : name;
      if (statSync(abs).isDirectory()) {
        walk(abs, relPath);
      } else {
        out.push(relPath);
      }
    }
  }
  walk(dir, '');
  return out.sort();
}

/**
 * Archive `srcDir` vers `archiveDir` de façon non destructive.
 *
 * @param {string} srcDir      Dossier source (ex. apps/mobile).
 * @param {string} archiveDir  Dossier d'archive (ex. apps/mobile-flutter-archive).
 * @param {{ failOnFile?: string }} [opts]
 *        failOnFile : chemin relatif déclenchant un échec simulé (pour les tests).
 * @throws {Error} en cas d'échec : laisse `srcDir` intact et supprime toute archive partielle.
 */
export function nonDestructiveArchive(srcDir, archiveDir, opts = {}) {
  const { failOnFile } = opts;
  const files = listFiles(srcDir);

  // --- Phase 1 : constitution de l'archive (la source n'est pas touchée) ---
  try {
    for (const rel of files) {
      if (failOnFile && rel === failOnFile) {
        throw new Error(`Echec simulé lors de l'archivage de « ${rel} »`);
      }
      const dest = path.join(archiveDir, rel);
      mkdirSync(path.dirname(dest), { recursive: true });
      copyFileSync(path.join(srcDir, rel), dest);
    }
  } catch (err) {
    // Rollback : retirer l'archive partielle, ne rien supprimer de la source.
    if (existsSync(archiveDir)) {
      rmSync(archiveDir, { recursive: true, force: true });
    }
    throw err;
  }

  // --- Phase 2 : retrait de la source UNIQUEMENT après archive complète et vérifiée ---
  const archived = listFiles(archiveDir);
  const expected = files.slice().sort();
  if (archived.length !== expected.length) {
    // Vérification d'intégrité : refuser de supprimer la source si l'archive est incomplète.
    rmSync(archiveDir, { recursive: true, force: true });
    throw new Error(
      'Archive incomplète : retrait de la source annulé pour éviter toute perte.',
    );
  }

  rmSync(srcDir, { recursive: true, force: true });
}
