/**
 * @jest-environment node
 *
 * Tests unitaires — module dépenses (domaine pur, tâche 22.1).
 *
 * Feature: mobile-expo-rewrite
 * Requirements:
 *   - 12.2/12.3 : montant entier en unités mineures + devise ISO 4217, jamais de flottant.
 *   - 12.4 : rejeter un montant/devise invalide, nommer le champ (FR), sans perte de données.
 *   - 12.6 : voix/OCR en échec → bascule sur le formulaire en pré-remplissant les champs reconnus.
 *   - 12.7 : associer exactement une catégorie ; défaut « Non catégorisé » si aucune sélection.
 *   - 12.8 : agréger les dépenses par devise (jamais inter-devises) pour la Marge_Nette.
 *
 * Le test de propriété nommé (Property 34) relève de la tâche 22.2 et n'est pas couvert ici.
 */
import { describe, it, expect } from '@jest/globals';

import {
  DEFAULT_EXPENSE_CATEGORY_ID,
  INVALID_EXPENSE_AMOUNT_MESSAGE,
  INVALID_EXPENSE_CURRENCY_MESSAGE,
  OCR_FALLBACK_MESSAGE,
  VOICE_FALLBACK_MESSAGE,
  expenseToMoney,
  resolveExpenseCategoryId,
  resolveExpenseEntry,
  sumExpensesByCurrency,
  validateExpenseInput,
} from './expense';

describe('validateExpenseInput — validation montant/devise (Req. 12.2, 12.3, 12.4)', () => {
  it('accepte un montant entier valide + devise ISO 4217 connue', () => {
    const result = validateExpenseInput({ amountMinor: 250_000, currency: 'CDF' });
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.value.amountMinor).toBe(250_000);
      expect(result.value.currency).toBe('CDF');
      expect(result.value.source).toBe('form');
    }
  });

  it('rejette un montant flottant en nommant le champ « montant » (FR)', () => {
    const result = validateExpenseInput({ amountMinor: 12.5, currency: 'CDF' });
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.field).toBe('montant');
      expect(result.message).toBe(INVALID_EXPENSE_AMOUNT_MESSAGE);
    }
  });

  it('rejette un montant nul ou négatif', () => {
    expect(validateExpenseInput({ amountMinor: 0, currency: 'CDF' }).valid).toBe(false);
    expect(validateExpenseInput({ amountMinor: -1, currency: 'CDF' }).valid).toBe(false);
  });

  it('rejette un montant au-delà du plafond 999 999 999 999', () => {
    expect(validateExpenseInput({ amountMinor: 1_000_000_000_000, currency: 'USD' }).valid).toBe(
      false,
    );
  });

  it('rejette une devise absente ou non conforme à ISO 4217 en nommant « devise »', () => {
    const missing = validateExpenseInput({ amountMinor: 100, currency: null });
    expect(missing.valid).toBe(false);
    if (!missing.valid) {
      expect(missing.field).toBe('devise');
      expect(missing.message).toBe(INVALID_EXPENSE_CURRENCY_MESSAGE);
    }
    expect(validateExpenseInput({ amountMinor: 100, currency: 'XX' }).valid).toBe(false);
    expect(validateExpenseInput({ amountMinor: 100, currency: 'ZZZ' }).valid).toBe(false);
  });
});

describe('catégorie par défaut « Non catégorisé » (Req. 12.7)', () => {
  it('applique la catégorie par défaut quand aucune n’est sélectionnée', () => {
    expect(resolveExpenseCategoryId(undefined)).toBe(DEFAULT_EXPENSE_CATEGORY_ID);
    expect(resolveExpenseCategoryId(null)).toBe(DEFAULT_EXPENSE_CATEGORY_ID);
    expect(resolveExpenseCategoryId('   ')).toBe(DEFAULT_EXPENSE_CATEGORY_ID);
  });

  it('conserve la catégorie sélectionnée par l’utilisateur', () => {
    expect(resolveExpenseCategoryId('transport')).toBe('transport');
  });

  it('résout la catégorie par défaut dans une saisie validée sans catégorie', () => {
    const result = validateExpenseInput({ amountMinor: 100, currency: 'CDF' });
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.value.categoryId).toBe(DEFAULT_EXPENSE_CATEGORY_ID);
    }
  });
});

describe('resolveExpenseEntry — voix/OCR → formulaire pré-rempli (Req. 12.5, 12.6)', () => {
  it('renvoie « ready » pour une reconnaissance vocale exploitable et valide', () => {
    const resolution = resolveExpenseEntry({
      ok: true,
      source: 'voice',
      fields: { amountMinor: 5_000, currency: 'CDF', categoryId: 'transport' },
    });
    expect(resolution.mode).toBe('ready');
    if (resolution.mode === 'ready') {
      expect(resolution.value.amountMinor).toBe(5_000);
      expect(resolution.value.source).toBe('voice');
      expect(resolution.value.categoryId).toBe('transport');
    }
  });

  it('bascule sur le formulaire (message vocal FR) quand la voix échoue, en pré-remplissant', () => {
    const resolution = resolveExpenseEntry({
      ok: false,
      source: 'voice',
      partial: { amountMinor: 5_000 },
    });
    expect(resolution.mode).toBe('fallback_form');
    if (resolution.mode === 'fallback_form') {
      expect(resolution.message).toBe(VOICE_FALLBACK_MESSAGE);
      expect(resolution.prefill).toEqual({ amountMinor: 5_000 });
    }
  });

  it('bascule sur le formulaire (message OCR FR) quand l’OCR produit un montant invalide', () => {
    const resolution = resolveExpenseEntry({
      ok: true,
      source: 'ocr',
      fields: { amountMinor: 12.5, currency: 'CDF' },
    });
    expect(resolution.mode).toBe('fallback_form');
    if (resolution.mode === 'fallback_form') {
      expect(resolution.message).toBe(OCR_FALLBACK_MESSAGE);
      // Les champs reconnus sont conservés pour pré-remplir le formulaire.
      expect(resolution.prefill).toEqual({ amountMinor: 12.5, currency: 'CDF' });
    }
  });

  it('pré-remplit avec un objet vide quand aucun champ n’a été reconnu', () => {
    const resolution = resolveExpenseEntry({ ok: false, source: 'ocr' });
    expect(resolution.mode).toBe('fallback_form');
    if (resolution.mode === 'fallback_form') {
      expect(resolution.prefill).toEqual({});
    }
  });
});

describe('intégration Marge_Nette — agrégation par devise (Req. 12.8)', () => {
  it('expose le montant d’une dépense sous forme Money', () => {
    expect(expenseToMoney({ amountMinor: 7_500, currency: 'USD' })).toEqual({
      amountMinor: 7_500,
      currency: 'USD',
    });
  });

  it('agrège les dépenses par devise sans mélanger les devises', () => {
    const totals = sumExpensesByCurrency([
      { amountMinor: 1_000, currency: 'CDF' },
      { amountMinor: 2_500, currency: 'CDF' },
      { amountMinor: 400, currency: 'USD' },
    ]);
    expect(totals.get('CDF')).toEqual({ amountMinor: 3_500, currency: 'CDF' });
    expect(totals.get('USD')).toEqual({ amountMinor: 400, currency: 'USD' });
    expect(totals.size).toBe(2);
  });

  it('renvoie une map vide pour aucune dépense', () => {
    expect(sumExpensesByCurrency([]).size).toBe(0);
  });
});
