/**
 * Correctif local de @gorhom/bottom-sheet 5.2.3 (exécuté en postinstall, idempotent).
 *
 * Bug amont : dans `useBoundingClientRect`, la lib teste `ref.current.unstable_getBoundingClientRect
 * !== null` avant d'appeler la méthode. Sur la nouvelle architecture (Fabric) avec
 * react-native-reanimated 4, le ref de la poignée n'expose PAS cette méthode : elle vaut
 * `undefined`. Or `undefined !== null` est `true`, donc la lib l'appelle quand même → crash de
 * rendu « undefined is not a function » (visible à l'ouverture de la Coquille_Maps / Tiroir_Inferieur).
 *
 * Le test correct est une vérification de type `function`, qui retombe proprement sur l'absence de
 * méthode en natif (le `handler` n'est alors pas invoqué, comportement attendu hors web).
 *
 * Ce script remplace, dans les trois variantes livrées (source + builds commonjs/module), le
 * motif fautif par un test `typeof … === 'function'`. Il est idempotent : ré-exécutable sans
 * effet si le correctif est déjà présent. À retirer dès qu'une version corrigée de
 * @gorhom/bottom-sheet est adoptée.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const PKG_DIR = path.join(__dirname, '..', 'node_modules', '@gorhom', 'bottom-sheet');

const TARGETS = [
  'src/hooks/useBoundingClientRect.ts',
  'lib/commonjs/hooks/useBoundingClientRect.js',
  'lib/module/hooks/useBoundingClientRect.js',
];

const BUGGY_UNSTABLE = 'if (ref.current.unstable_getBoundingClientRect !== null) {';
const FIXED_UNSTABLE =
  "if (typeof ref.current.unstable_getBoundingClientRect === 'function') {";
const BUGGY_STABLE = 'if (ref.current.getBoundingClientRect !== null) {';
const FIXED_STABLE = "if (typeof ref.current.getBoundingClientRect === 'function') {";

let patched = 0;
let skipped = 0;

for (const rel of TARGETS) {
  const file = path.join(PKG_DIR, rel);
  if (!fs.existsSync(file)) {
    // Variante absente selon la version installée : on ignore sans échouer.
    continue;
  }
  const original = fs.readFileSync(file, 'utf8');
  let next = original;
  if (next.includes(BUGGY_UNSTABLE)) next = next.split(BUGGY_UNSTABLE).join(FIXED_UNSTABLE);
  if (next.includes(BUGGY_STABLE)) next = next.split(BUGGY_STABLE).join(FIXED_STABLE);
  if (next !== original) {
    fs.writeFileSync(file, next, 'utf8');
    patched += 1;
  } else {
    skipped += 1;
  }
}

// Ne jamais faire échouer l'install : le correctif est best-effort.
console.log(
  `[OpaysBiz] Correctif @gorhom/bottom-sheet useBoundingClientRect — ${patched} fichier(s) corrigé(s), ${skipped} déjà à jour/ignoré(s).`,
);
