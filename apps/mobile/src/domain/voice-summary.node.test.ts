/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 40 : Contenu du récapitulatif TTS (tâche 24.6).
 *
 * Feature: mobile-expo-rewrite, Property 40: Pour tout brouillon, le récapitulatif énoncé par le
 * Module_TTS contient le type d'opération, le montant, et l'article/quantité (vente) ou la
 * catégorie (dépense).
 *
 * **Validates: Requirements 14.9**
 *
 * Logique pure du domaine (`buildDraftSummaryFr`, src/domain/voice.ts) — aucune I/O ni synthèse
 * vocale (l'énonciation relève de la couche Data via le `TtsProvider`). Le test tourne dans le
 * projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import { buildDraftSummaryFr, type DraftOperation } from './voice';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/** Devises ISO 4217 du périmètre (montants en unités mineures entières — OHADA). */
const currencyArb = fc.constantFrom('CDF', 'USD', 'EUR');

/**
 * Brouillon de **vente** porteur des champs pertinents pour le récapitulatif : article
 * (`productId`), quantité (`qty`) et un prix unitaire + devise rendant le **montant** disponible.
 */
const saleDraftArb: fc.Arbitrary<DraftOperation> = fc
  .record({
    productId: fc.uuid(),
    qty: fc.integer({ min: 1, max: 1000 }),
    unitPriceMinor: fc.integer({ min: 1, max: 1_000_000_000 }),
    currency: currencyArb,
  })
  .map((fields) => ({
    kind: 'sale' as const,
    fields,
    missing: [],
    rawTranscript: `vente de ${fields.qty} ${fields.productId}`,
    confidence: 0.9,
  }));

/**
 * Brouillon de **dépense** porteur des champs pertinents : **montant** (`amountMinor`) + devise et
 * **catégorie** (`categoryId`).
 */
const expenseDraftArb: fc.Arbitrary<DraftOperation> = fc
  .record({
    amountMinor: fc.integer({ min: 1, max: 1_000_000_000_000 }),
    currency: currencyArb,
    categoryId: fc.uuid(),
  })
  .map((fields) => ({
    kind: 'expense' as const,
    fields,
    missing: [],
    rawTranscript: `dépense de ${fields.amountMinor} ${fields.categoryId}`,
    confidence: 0.9,
  }));

describe('Property 40 — Contenu du récapitulatif TTS (Req. 14.9)', () => {
  // Feature: mobile-expo-rewrite, Property 40: Contenu du récapitulatif TTS
  it('contient le type, le montant, et l\'article/quantité (vente) ou la catégorie (dépense)', () => {
    fc.assert(
      fc.property(fc.oneof(saleDraftArb, expenseDraftArb), (draft) => {
        const summary = buildDraftSummaryFr(draft);

        if (draft.kind === 'sale') {
          const productId = draft.fields['productId'] as string;
          const qty = draft.fields['qty'] as number;
          const unitPrice = draft.fields['unitPriceMinor'] as number;

          // Type d'opération.
          expect(summary).toContain('Vente');
          // Article et quantité.
          expect(summary).toContain(productId);
          expect(summary).toContain(String(qty));
          // Montant (prix unitaire × quantité, en unités mineures entières).
          expect(summary).toContain(String(unitPrice * qty));
        } else {
          const amount = draft.fields['amountMinor'] as number;
          const categoryId = draft.fields['categoryId'] as string;

          // Type d'opération.
          expect(summary).toContain('Dépense');
          // Montant.
          expect(summary).toContain(String(amount));
          // Catégorie.
          expect(summary).toContain(categoryId);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
