/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 44 : Correction d'un champ unique (tâche 24.10).
 *
 * Feature: mobile-expo-rewrite, Property 44: Correction d'un champ unique : pour tout brouillon et
 * toute correction ciblant un champ, seul ce champ est modifié, les autres champs restant
 * inchangés ; la liste `missing` est recalculée ; le brouillon d'origine n'est pas muté (fonction
 * pure).
 *
 * **Validates: Requirements 15.6**
 *
 * Logique pure du domaine (`correctDraftField`, src/domain/nlu.ts) — aucune I/O, applicable hors
 * ligne. Le test tourne dans le projet Jest « node » (convention `*.node.test.ts` +
 * `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import { correctDraftField } from './nlu';
import {
  missingRequiredFields,
  type DraftKind,
  type DraftOperation,
} from './voice';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/** Valeur de champ arbitraire (chaîne non vide ou nombre fini), comme dans un brouillon. */
const fieldValueArb: fc.Arbitrary<string | number> = fc.oneof(
  fc.string({ minLength: 1 }),
  fc.integer({ min: 0, max: 1_000_000 }),
);

/** Nom de champ arbitraire (inclut les champs obligatoires pour exercer le recalcul de `missing`). */
const fieldNameArb: fc.Arbitrary<string> = fc.constantFrom(
  'productId',
  'qty',
  'unitPriceMinor',
  'amountMinor',
  'currency',
  'categoryId',
  'note',
);

/** Génère un brouillon arbitraire (intention quelconque, champs arbitraires). */
const draftArb: fc.Arbitrary<DraftOperation> = fc
  .record({
    kind: fc.constantFrom<DraftKind | 'unknown'>('sale', 'expense', 'unknown'),
    fields: fc.dictionary(fieldNameArb, fieldValueArb, { maxKeys: 6 }),
    rawTranscript: fc.string(),
    confidence: fc.double({ min: 0, max: 1, noNaN: true }),
  })
  .map(({ kind, fields, rawTranscript, confidence }) => ({
    kind,
    fields,
    missing: missingRequiredFields(kind, fields),
    rawTranscript,
    confidence,
  }));

describe('Property 44 — Correction d’un champ unique (Req. 15.6)', () => {
  // Feature: mobile-expo-rewrite, Property 44: Correction d'un champ unique : seul le champ ciblé
  // change, les autres restent inchangés, `missing` est recalculé, le brouillon d'origine n'est
  // pas muté.
  it('ne modifie que le champ ciblé, préserve les autres, recalcule `missing` et reste pur', () => {
    fc.assert(
      fc.property(draftArb, fieldNameArb, fieldValueArb, (draft, field, value) => {
        // Instantané profond du brouillon d'origine pour détecter toute mutation.
        const before = JSON.parse(JSON.stringify(draft)) as DraftOperation;

        const corrected = correctDraftField(draft, field, value);

        // 1) Le champ ciblé prend exactement la nouvelle valeur.
        expect(corrected.fields[field]).toBe(value);

        // 2) Tous les autres champs restent strictement inchangés.
        for (const key of Object.keys(corrected.fields)) {
          if (key !== field) {
            expect(corrected.fields[key]).toBe(draft.fields[key]);
          }
        }
        // Aucun champ d'origine (autre que le champ ciblé) n'a disparu.
        for (const key of Object.keys(before.fields)) {
          if (key !== field) {
            expect(corrected.fields[key]).toBe(before.fields[key]);
          }
        }

        // 3) L'intention et la transcription brute sont préservées.
        expect(corrected.kind).toBe(draft.kind);
        expect(corrected.rawTranscript).toBe(draft.rawTranscript);
        expect(corrected.confidence).toBe(draft.confidence);

        // 4) `missing` est recalculé en cohérence avec les champs corrigés.
        expect(corrected.missing).toEqual(missingRequiredFields(draft.kind, corrected.fields));

        // 5) Fonction pure : le brouillon d'origine n'est pas muté.
        expect(draft).toEqual(before);
        expect(corrected).not.toBe(draft);
        expect(corrected.fields).not.toBe(draft.fields);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
