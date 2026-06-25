// Utilitaires de test pour la migration/archivage (spec mobile-expo-rewrite, tâche 1.2).

import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readdirSync,
  statSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * Liste récursivement les chemins de fichiers (relatifs à `dir`), en séparateurs POSIX,
 * de façon déterministe (triée). Renvoie [] si `dir` n'existe pas.
 */
export function listFilesRecursive(dir) {
  const out = [];
  function walk(current, rel) {
    let entries;
    try {
      entries = readdirSync(current);
    } catch {
      return;
    }
    for (const name of entries) {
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
 * Construit une arborescence temporaire simulant un dossier Flutter à archiver.
 * Renvoie { root, srcDir, archiveDir } ; `archiveDir` n'existe pas encore.
 */
export function makeTempTree() {
  const root = mkdtempSync(path.join(tmpdir(), 'opaysbiz-archive-'));
  const srcDir = path.join(root, 'mobile');
  const archiveDir = path.join(root, 'mobile-flutter-archive');

  mkdirSync(path.join(srcDir, 'lib'), { recursive: true });
  mkdirSync(path.join(srcDir, 'test'), { recursive: true });

  writeFileSync(path.join(srcDir, 'pubspec.yaml'), 'name: opaysbiz\n');
  writeFileSync(path.join(srcDir, 'lib', 'main.dart'), 'void main() {}\n');
  writeFileSync(
    path.join(srcDir, 'lib', 'app.dart'),
    'class App {}\n',
  );
  writeFileSync(
    path.join(srcDir, 'test', 'app_test.dart'),
    'void main() {}\n',
  );

  return { root, srcDir, archiveDir };
}

/** Supprime récursivement un dossier temporaire (sans échouer s'il est absent). */
export function cleanupTemp(root) {
  rmSync(root, { recursive: true, force: true });
}
