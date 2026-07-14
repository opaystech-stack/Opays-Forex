/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 55 : Complétude de la facture générée (tâche 14.2).
 *
 * Feature: mobile-expo-rewrite, Property 55: Complétude de la facture générée : pour toute vente
 * confirmée disposant des données minimales, generateInvoice produit une facture contenant
 * l'identifiant de la vente, la date/heure, l'identité commerçant/magasin, chaque ligne
 * (quantité + prix unitaire) et le montant total ; si une donnée minimale manque, aucune facture
 * (même partielle) n'est produite et le message nomme la donnée manquante.
 *
 * **Validates: Requirements 20.1, 20.4**
 *
 * Logique pure du domaine (`generateInvoice`, src/domain/invoice.ts) — aucune I/O. Le test tourne
 * dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  generateInvoice,
  INVOICE_INCOMPLETE_MESSAGE_PREFIX,
  INVOICE_MAX_LINE_QTY,
  type InvoiceGenerationInput,
  type ProductNameResolver,
} from './invoice';
import { MAX_AMOUNT_MINOR, MIN_AMOUNT_MINOR } from './money';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/** Devises ISO 4217 valides (sous-ensemble reconnu par le domaine `money`). */
const VALID_CURRENCIES = ['CDF', 'USD', 'EUR', 'XAF', 'ZAR'] as const;

/** Chaîne non vide (au moins un caractère non blanc après trim). */
const nonEmptyStringArb: fc.Arbitrary<string> = fc
  .string({ minLength: 1, maxLength: 40 })
  .filter((s) => s.trim().length > 0);

/**
 * Vue générée d'une ligne de vente, augmentée du **nom** de l'article (résolu hors de la table
 * produits via {@link ProductNameResolver}).
 */
interface GenLine {
  productId: string;
  qty: number;
  unitPriceMinor: number;
  name: string;
}

/** Vente confirmée générée disposant de **toutes** les données minimales. */
interface GenSale {
  id: string;
  createdAt: number;
  merchantOrStore: string;
  currency: string;
  totalMinor: number;
  lines: GenLine[];
}

const genLineArb: fc.Arbitrary<GenLine> = fc.record({
  productId: fc.uuid(),
  qty: fc.integer({ min: 1, max: INVOICE_MAX_LINE_QTY }),
  unitPriceMinor: fc.integer({ min: MIN_AMOUNT_MINOR, max: MAX_AMOUNT_MINOR }),
  name: nonEmptyStringArb,
});

/** Génère une vente confirmée intégralement valide (au moins une ligne). */
const completeSaleArb: fc.Arbitrary<GenSale> = fc.record({
  id: fc.uuid(),
  createdAt: fc.integer({ min: 1, max: 4_000_000_000_000 }),
  merchantOrStore: nonEmptyStringArb,
  currency: fc.constantFrom(...VALID_CURRENCIES),
  totalMinor: fc.integer({ min: MIN_AMOUNT_MINOR, max: MAX_AMOUNT_MINOR }),
  lines: fc.array(genLineArb, { minLength: 1, maxLength: 6 }),
});

/**
 * Construit l'entrée de génération + un résolveur de noms pur à partir d'une vente générée.
 * Le résolveur associe chaque `productId` à son nom (ou `undefined` si nom vide).
 */
function buildInput(sale: GenSale): InvoiceGenerationInput {
  const names = new Map<string, string>();
  for (const line of sale.lines) {
    names.set(line.productId, line.name);
  }
  const resolveProductName: ProductNameResolver = (productId) =>
    names.get(productId);

  return {
    sale: {
      id: sale.id,
      createdAt: sale.createdAt,
      currency: sale.currency,
      totalMinor: sale.totalMinor,
      lines: sale.lines.map((l) => ({
        productId: l.productId,
        qty: l.qty,
        unitPriceMinor: l.unitPriceMinor,
      })),
    },
    merchantOrStore: sale.merchantOrStore,
    resolveProductName,
  };
}

/** Types de corruption d'une donnée minimale, avec le libellé FR attendu dans le message. */
type Corruption =
  | 'id'
  | 'createdAt'
  | 'merchant'
  | 'currency'
  | 'total'
  | 'noLines'
  | 'name'
  | 'qty'
  | 'price';

/**
 * Retire/altère **une** donnée minimale de la vente et renvoie le libellé FR qui doit alors être
 * nommé dans le message de blocage (Req. 20.4).
 */
function corrupt(
  sale: GenSale,
  kind: Corruption,
  lineIndex: number,
): { corrupted: GenSale; expectedLabel: string } {
  const corrupted: GenSale = {
    ...sale,
    lines: sale.lines.map((l) => ({ ...l })),
  };
  const i = sale.lines.length > 0 ? lineIndex % sale.lines.length : 0;
  const n = i + 1; // numéro de ligne lisible (1-indexé), tel que produit par le domaine.

  switch (kind) {
    case 'id':
      corrupted.id = '   ';
      return { corrupted, expectedLabel: 'identifiant de la vente' };
    case 'createdAt':
      corrupted.createdAt = 0;
      return { corrupted, expectedLabel: 'date et heure de la vente' };
    case 'merchant':
      corrupted.merchantOrStore = '   ';
      return {
        corrupted,
        expectedLabel: 'identité du commerçant ou du magasin',
      };
    case 'currency':
      corrupted.currency = 'ZZZ';
      return { corrupted, expectedLabel: 'devise' };
    case 'total':
      corrupted.totalMinor = 0;
      return { corrupted, expectedLabel: 'montant total' };
    case 'noLines':
      corrupted.lines = [];
      return { corrupted, expectedLabel: 'articles' };
    case 'name':
      corrupted.lines[i]!.name = '   ';
      return { corrupted, expectedLabel: `nom de l'article (ligne ${n})` };
    case 'qty':
      corrupted.lines[i]!.qty = 0;
      return { corrupted, expectedLabel: `quantité (ligne ${n})` };
    case 'price':
      corrupted.lines[i]!.unitPriceMinor = 0;
      return { corrupted, expectedLabel: `prix unitaire (ligne ${n})` };
  }
}

const corruptionArb: fc.Arbitrary<Corruption> = fc.constantFrom(
  'id',
  'createdAt',
  'merchant',
  'currency',
  'total',
  'noLines',
  'name',
  'qty',
  'price',
);

describe('Property 55 — Complétude de la facture générée (Req. 20.1, 20.4)', () => {
  // Feature: mobile-expo-rewrite, Property 55: Complétude de la facture générée
  it('produit une facture complète si les données minimales sont présentes, et bloque (sans facture partielle) en nommant la donnée manquante sinon', () => {
    // Sens direct (Req. 20.1) : données minimales complètes → facture complète et fidèle.
    fc.assert(
      fc.property(completeSaleArb, (sale) => {
        const input = buildInput(sale);
        const result = generateInvoice(input);

        expect(result.ok).toBe(true);
        if (!result.ok) return; // garde de typage

        const { invoice } = result;
        // Identifiant, date/heure, identité, total, devise.
        expect(invoice.saleId).toBe(sale.id);
        expect(invoice.createdAt).toBe(sale.createdAt);
        expect(invoice.merchantOrStore).toBe(sale.merchantOrStore.trim());
        expect(invoice.totalMinor).toBe(sale.totalMinor);
        expect(invoice.currency).toBe(sale.currency);

        // Chaque ligne : nom résolu + quantité + prix unitaire, dans l'ordre.
        expect(invoice.lines).toHaveLength(sale.lines.length);
        sale.lines.forEach((src, idx) => {
          const line = invoice.lines[idx]!;
          expect(line.name).toBe(src.name.trim());
          expect(line.qty).toBe(src.qty);
          expect(line.unitPriceMinor).toBe(src.unitPriceMinor);
        });
      }),
      { numRuns: NUM_RUNS },
    );

    // Sens réciproque (Req. 20.4) : une donnée minimale manquante → blocage, aucune facture
    // (même partielle), message FR nommant la donnée manquante.
    fc.assert(
      fc.property(
        completeSaleArb,
        corruptionArb,
        fc.nat(),
        (sale, kind, lineIndex) => {
          const { corrupted, expectedLabel } = corrupt(sale, kind, lineIndex);
          const result = generateInvoice(buildInput(corrupted));

          // Génération bloquée : aucune facture, même partielle.
          expect(result.ok).toBe(false);
          if (result.ok) return; // garde de typage
          expect(result).not.toHaveProperty('invoice');

          // Le message nomme la donnée manquante (préfixe FR + libellé attendu).
          expect(result.message.startsWith(INVOICE_INCOMPLETE_MESSAGE_PREFIX)).toBe(
            true,
          );
          expect(result.missing).toContain(expectedLabel);
          expect(result.message).toContain(expectedLabel);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
