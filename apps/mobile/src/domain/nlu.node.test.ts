/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 42 : NLU local sans perte de donnée (tâche 24.8).
 *
 * Feature: mobile-expo-rewrite, Property 42: NLU local sans perte de donnée : pour toute
 * transcription, le Parseur_NLU_Local (`parseLocalNlu`) produit un brouillon conservant la
 * transcription brute ; les champs obligatoires non extraits sont marqués « à compléter » et
 * aucune donnée n'est perdue.
 *
 * **Validates: Requirements 15.4**
 *
 * Logique pure du domaine (`parseLocalNlu`, src/domain/nlu.ts) — aucune I/O, exécutable hors
 * ligne. Le test tourne dans le projet Jest « node » (convention `*.node.test.ts` +
 * `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  FIELD_TO_COMPLETE_MARKER,
  fieldsToComplete,
  parseLocalNlu,
} from './nlu';
import {
  EXPENSE_REQUIRED_FIELDS,
  SALE_REQUIRED_FIELDS,
} from './voice';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 300;

/** Une valeur de champ est « exploitable » (même règle que le domaine). */
function hasUsableValue(value: string | number | undefined): boolean {
  if (typeof value === 'number') {
    return Number.isFinite(value);
  }
  if (typeof value === 'string') {
    return value.trim().length > 0;
  }
  return false;
}

/**
 * Générateur de transcriptions « intelligent » : couvre à la fois des chaînes totalement
 * arbitraires (bruit, vide, symboles) et des phrases françaises plausibles mêlant mots-clés
 * d'intention (vente / dépense), nombres, devises et mots de contenu — afin d'exercer aussi bien
 * les branches `unknown` que les extractions partielles ou complètes.
 */
const intentWords = fc.constantFrom(
  'vente',
  'vends',
  'vendu',
  'dépense',
  'achat',
  'payer',
  'facture',
);
const numberWords = fc.constantFrom('2', '10', '5000', 'trois', 'cinq', 'douze');
const currencyWords = fc.constantFrom('francs', 'dollars', 'euros', 'FC', 'USD', '$');
const contentWords = fc.constantFrom('sacs', 'perles', 'transport', 'tissu', 'riz', 'loyer');

/** Phrase plausible : assemble dans un ordre arbitraire des fragments métier. */
const frenchPhraseArb: fc.Arbitrary<string> = fc
  .array(fc.oneof(intentWords, numberWords, currencyWords, contentWords, fc.constant('de')), {
    minLength: 1,
    maxLength: 8,
  })
  .map((parts) => parts.join(' '));

const transcriptArb: fc.Arbitrary<string> = fc.oneof(
  { weight: 3, arbitrary: frenchPhraseArb },
  { weight: 1, arbitrary: fc.string() },
  { weight: 1, arbitrary: fc.string({ unit: 'grapheme' }) },
);

describe('Property 42 — NLU local sans perte de donnée (Req. 15.4)', () => {
  // Feature: mobile-expo-rewrite, Property 42: NLU local sans perte de donnée
  it('conserve toujours la transcription brute, marque les champs non extraits « à compléter » et ne perd aucune donnée', () => {
    fc.assert(
      fc.property(transcriptArb, (transcript) => {
        const draft = parseLocalNlu(transcript);

        // 1) Aucune perte : la transcription brute est conservée à l'identique.
        expect(draft.rawTranscript).toBe(transcript);

        // 2) Le type reconnu reste dans le domaine attendu, la confiance est bornée [0,1].
        expect(['sale', 'expense', 'unknown']).toContain(draft.kind);
        expect(draft.confidence).toBeGreaterThanOrEqual(0);
        expect(draft.confidence).toBeLessThanOrEqual(1);

        // 3) Les champs non extraits sont marqués « à compléter » : la table d'affichage couvre
        //    exactement la liste `missing`, chaque entrée portant le marqueur français.
        const toComplete = fieldsToComplete(draft);
        expect(Object.keys(toComplete).sort()).toEqual([...draft.missing].sort());
        for (const field of draft.missing) {
          expect(toComplete[field]).toBe(FIELD_TO_COMPLETE_MARKER);
        }

        // 4) Aucune donnée perdue / aucune incohérence : un champ obligatoire est SOIT présent
        //    avec une valeur exploitable, SOIT listé dans `missing » — jamais les deux, jamais
        //    ni l'un ni l'autre.
        if (draft.kind === 'unknown') {
          // Intention non reconnue : aucun champ extrait, marqueur générique non vide.
          expect(draft.fields).toEqual({});
          expect(draft.missing).toEqual(['kind']);
        } else {
          const required =
            draft.kind === 'sale' ? SALE_REQUIRED_FIELDS : EXPENSE_REQUIRED_FIELDS;
          for (const field of required) {
            const present = hasUsableValue(draft.fields[field]);
            const isMissing = draft.missing.includes(field);
            // Partition stricte : exactement l'un des deux est vrai (XOR).
            expect(present).toBe(!isMissing);
          }
          // `missing` ne contient que des champs obligatoires (aucun champ inventé).
          for (const field of draft.missing) {
            expect(required).toContain(field);
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
