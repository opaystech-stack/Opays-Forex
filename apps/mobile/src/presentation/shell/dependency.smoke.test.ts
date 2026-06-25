/**
 * Test de smoke d'intégration de dépendance — Tiroir_Inferieur.
 *
 * Vérifie, par inspection des fichiers du projet (sans rendu natif) :
 *  - `@gorhom/bottom-sheet` est déclaré et **épinglé à une version exacte**
 *    (MAJEUR.MINEUR.CORRECTIF, sans `^`/`~`/plage) dans `apps/mobile/package.json`
 *    (Req. 16.3) ;
 *  - le layout racine monte `GestureHandlerRootView` et `BottomSheetModalProvider`
 *    afin que le Tiroir_Inferieur reconnaisse les gestes sur tout l'arbre (Req. 7.1).
 *
 * La verdeur de la suite complète et le code de sortie 0 (Req. 16.1, 16.2) sont
 * assurés par l'exécution `jest --ci` du checkpoint final (tâche 19).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 7.1, 16.1, 16.2, 16.3
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';

const APP_ROOT = path.resolve(__dirname, '..', '..', '..');

function readFile(rel: string): string {
  return fs.readFileSync(path.join(APP_ROOT, rel), 'utf8');
}

/** Version « épinglée exacte » : pas de plage (^ ~ >= <= > <), pas de joker, pas d'union. */
function isPinnedExactVersion(spec: string): boolean {
  return /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(spec.trim());
}

describe('Dépendance Tiroir_Inferieur (@gorhom/bottom-sheet) — smoke (Req. 7.1, 16.3)', () => {
  const pkg = JSON.parse(readFile('package.json')) as {
    dependencies?: Record<string, string>;
  };

  it('déclare @gorhom/bottom-sheet en dépendance', () => {
    expect(pkg.dependencies?.['@gorhom/bottom-sheet']).toBeDefined();
  });

  it('épingle @gorhom/bottom-sheet à une version exacte (Req. 16.3)', () => {
    const spec = pkg.dependencies?.['@gorhom/bottom-sheet'] as string;
    expect(isPinnedExactVersion(spec)).toBe(true);
  });

  it('monte GestureHandlerRootView et BottomSheetModalProvider au niveau racine (Req. 7.1)', () => {
    const layout = readFile(path.join('app', '_layout.tsx'));
    expect(layout).toMatch(/GestureHandlerRootView/);
    expect(layout).toMatch(/BottomSheetModalProvider/);
    expect(layout).toMatch(/from ['"]@gorhom\/bottom-sheet['"]/);
    expect(layout).toMatch(/from ['"]react-native-gesture-handler['"]/);
  });
});
