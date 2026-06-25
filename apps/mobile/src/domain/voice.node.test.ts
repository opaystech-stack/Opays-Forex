/**
 * @jest-environment node
 *
 * Tests unitaires — logique pure du Voice Gatekeeper (domaine, tâche 24.1).
 *
 * Feature: mobile-expo-rewrite
 * Requirements:
 *   - 14.1 / 14.2 : reconnaissance vente → Brouillon_Vente, dépense → Brouillon_Depense.
 *   - 14.7 : intention non reconnue ou champ obligatoire absent → brouillon non persistable.
 *   - 14.9 : récapitulatif FR (type, montant, article/quantité ou catégorie).
 *
 * Les tests de propriété nommés (Property 37–44) relèvent des tâches 24.3–24.10 et ne sont pas
 * implémentés ici.
 */
import { describe, it, expect } from '@jest/globals';
import {
  buildDraftSummaryFr,
  isPersistableDraft,
  missingRequiredFields,
  normalizeDraft,
  VOICE_UNRECOGNIZED_PROMPT_FR,
  type RawRecognition,
} from './voice';

describe('normalizeDraft — normalisation d’un brouillon (tâche 24.1)', () => {
  it('produit un Brouillon_Vente persistable depuis une vente reconnue (Req. 14.1)', () => {
    const raw: RawRecognition = { kind: 'sale', fields: { productId: 'p1', qty: 2 }, confidence: 0.9 };
    const draft = normalizeDraft(raw, 'vends 2 sacs');
    expect(draft.kind).toBe('sale');
    expect(draft.missing).toHaveLength(0);
    expect(draft.rawTranscript).toBe('vends 2 sacs');
    expect(isPersistableDraft(draft)).toBe(true);
  });

  it('produit un Brouillon_Depense persistable depuis une dépense reconnue (Req. 14.2)', () => {
    const raw: RawRecognition = {
      kind: 'expense',
      fields: { amountMinor: 5000, currency: 'CDF' },
      confidence: 0.8,
    };
    const draft = normalizeDraft(raw, 'dépense 5000 francs transport');
    expect(draft.kind).toBe('expense');
    expect(isPersistableDraft(draft)).toBe(true);
  });

  it('conserve toujours la transcription brute et borne la confiance dans [0,1]', () => {
    const raw: RawRecognition = { kind: 'unknown', fields: {}, confidence: 2.5 };
    const draft = normalizeDraft(raw, 'blabla');
    expect(draft.rawTranscript).toBe('blabla');
    expect(draft.confidence).toBe(1);
  });

  it('marque un brouillon non persistable si l’intention est inconnue (Req. 14.7)', () => {
    const draft = normalizeDraft({ kind: 'unknown', fields: {}, confidence: 0.3 }, '???');
    expect(isPersistableDraft(draft)).toBe(false);
    expect(draft.missing.length).toBeGreaterThan(0);
  });

  it('liste les champs obligatoires manquants d’une vente (Req. 14.7)', () => {
    expect(missingRequiredFields('sale', { qty: 2 })).toEqual(['productId']);
    expect(missingRequiredFields('sale', { productId: 'p1' })).toEqual(['qty']);
    expect(missingRequiredFields('sale', { productId: 'p1', qty: 2 })).toEqual([]);
  });

  it('liste les champs obligatoires manquants d’une dépense (Req. 14.7)', () => {
    expect(missingRequiredFields('expense', { amountMinor: 100 })).toEqual(['currency']);
    expect(missingRequiredFields('expense', { currency: 'USD' })).toEqual(['amountMinor']);
    expect(missingRequiredFields('expense', { amountMinor: 100, currency: 'USD' })).toEqual([]);
  });

  it('considère une chaîne vide ou un nombre non fini comme manquant', () => {
    expect(missingRequiredFields('sale', { productId: '   ', qty: 2 })).toEqual(['productId']);
    expect(missingRequiredFields('expense', { amountMinor: NaN, currency: 'USD' })).toEqual([
      'amountMinor',
    ]);
  });
});

describe('buildDraftSummaryFr — récapitulatif TTS français (Req. 14.9)', () => {
  it('énonce le type, l’article/quantité et le montant d’une vente', () => {
    const draft = normalizeDraft(
      { kind: 'sale', fields: { productId: 'p1', qty: 3, unitPriceMinor: 2000, currency: 'CDF' }, confidence: 1 },
      't',
    );
    const summary = buildDraftSummaryFr(draft);
    expect(summary).toContain('Vente');
    expect(summary).toContain('3 × article p1');
    expect(summary).toContain('6000 CDF');
  });

  it('énonce le type, le montant et la catégorie d’une dépense', () => {
    const draft = normalizeDraft(
      { kind: 'expense', fields: { amountMinor: 5000, currency: 'CDF', categoryId: 'Transport' }, confidence: 1 },
      't',
    );
    const summary = buildDraftSummaryFr(draft);
    expect(summary).toContain('Dépense');
    expect(summary).toContain('5000 CDF');
    expect(summary).toContain('catégorie Transport');
  });

  it('applique la catégorie par défaut « Non catégorisé » si absente', () => {
    const draft = normalizeDraft(
      { kind: 'expense', fields: { amountMinor: 100, currency: 'USD' }, confidence: 1 },
      't',
    );
    expect(buildDraftSummaryFr(draft)).toContain('catégorie Non catégorisé');
  });

  it('renvoie l’invite à répéter pour un brouillon inconnu', () => {
    const draft = normalizeDraft({ kind: 'unknown', fields: {}, confidence: 0 }, '???');
    expect(buildDraftSummaryFr(draft)).toBe(VOICE_UNRECOGNIZED_PROMPT_FR);
  });
});
