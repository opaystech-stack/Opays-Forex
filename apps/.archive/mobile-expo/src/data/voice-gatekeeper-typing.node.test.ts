/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 37 : Typage du brouillon Voice Gatekeeper
 * (tâche 24.3).
 *
 * Feature: mobile-expo-rewrite, Property 37: Typage du brouillon Voice Gatekeeper — pour toute
 * commande vocale reconnue comme vente, le Voice_Gatekeeper produit un Brouillon_Vente ; pour
 * toute commande reconnue comme dépense, il produit un Brouillon_Depense.
 *
 * **Validates: Requirements 14.1, 14.2, 14.3**
 *
 * On pilote l'intention reconnue via une **couture `DraftRecognizer` factice** (stub) afin
 * d'isoler le *gating* du moteur de reconnaissance (NLU local / backend, tâche 24.2). Le
 * brouillon produit par `buildDraft` est tenu en mémoire (`pendingDraft`) et présenté pour
 * validation avant toute écriture (Req. 14.3) ; aucun service métier n'est sollicité ici.
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 * Convention de projet « node » : suffixe `*.node.test.ts` + `@jest-environment node`.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  VoiceGatekeeper,
  type DraftRecognizer,
  type DraftSource,
  type TtsProvider,
} from './voice-gatekeeper';
import type { RawRecognition } from '../domain/voice';
import type { SaleService } from './sale-service';
import type { ExpenseService } from './expense-service';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/**
 * Couture de reconnaissance **factice** : renvoie une reconnaissance prédéterminée, ce qui permet
 * de piloter l'intention (`sale` / `expense`) sans dépendre du moteur NLU réel. Mémorise le
 * dernier appel afin de vérifier que le gatekeeper transmet bien la transcription et la source.
 */
class StubDraftRecognizer implements DraftRecognizer {
  lastTranscript: string | null = null;
  lastSource: DraftSource | null = null;

  constructor(private readonly recognition: RawRecognition) {}

  recognize(transcript: string, source: DraftSource): RawRecognition {
    this.lastTranscript = transcript;
    this.lastSource = source;
    return this.recognition;
  }
}

/**
 * Services et TTS factices : `buildDraft` ne déclenche aucune écriture ni énonciation (Req. 14.4),
 * ces dépendances ne doivent donc jamais être appelées dans ce test. On lève si elles le sont.
 */
const failingSaleService = {
  confirmSale: () => {
    throw new Error('SaleService ne doit pas être appelé par buildDraft');
  },
} as unknown as SaleService;

const failingExpenseService = {
  recordExpense: () => {
    throw new Error('ExpenseService ne doit pas être appelé par buildDraft');
  },
} as unknown as ExpenseService;

const failingTts: TtsProvider = {
  speakFr: () => {
    throw new Error('TtsProvider ne doit pas être appelé par buildDraft');
  },
};

/** Champs candidats arbitraires d'une vente reconnue (article + quantité, prix optionnel). */
const saleFieldsArb: fc.Arbitrary<Record<string, string | number>> = fc.record(
  {
    productId: fc.uuid(),
    qty: fc.integer({ min: 1, max: 1000 }),
    unitPriceMinor: fc.integer({ min: 1, max: 999_999_999_999 }),
  },
  { requiredKeys: ['productId', 'qty'] },
);

/** Champs candidats arbitraires d'une dépense reconnue (montant + devise, catégorie optionnelle). */
const expenseFieldsArb: fc.Arbitrary<Record<string, string | number>> = fc.record(
  {
    amountMinor: fc.integer({ min: 1, max: 999_999_999_999 }),
    currency: fc.constantFrom('CDF', 'USD', 'EUR'),
    categoryId: fc.uuid(),
  },
  { requiredKeys: ['amountMinor', 'currency'] },
);

/** Reconnaissance arbitraire dont l'intention est explicitement `sale` ou `expense`. */
const recognitionArb: fc.Arbitrary<RawRecognition> = fc.oneof(
  saleFieldsArb.chain((fields) =>
    fc.record({
      kind: fc.constant<'sale'>('sale'),
      fields: fc.constant(fields),
      confidence: fc.double({ min: 0, max: 1, noNaN: true }),
    }),
  ),
  expenseFieldsArb.chain((fields) =>
    fc.record({
      kind: fc.constant<'expense'>('expense'),
      fields: fc.constant(fields),
      confidence: fc.double({ min: 0, max: 1, noNaN: true }),
    }),
  ),
);

describe('Property 37 — Typage du brouillon Voice Gatekeeper (Req. 14.1, 14.2, 14.3)', () => {
  // Feature: mobile-expo-rewrite, Property 37: Typage du brouillon Voice Gatekeeper
  it('produit un Brouillon_Vente pour une vente reconnue et un Brouillon_Depense pour une dépense reconnue', () => {
    fc.assert(
      fc.property(
        recognitionArb,
        fc.string(),
        fc.constantFrom<DraftSource>('backend', 'local_nlu'),
        (recognition, transcript, source) => {
          const recognizer = new StubDraftRecognizer(recognition);
          const gatekeeper = new VoiceGatekeeper({
            recognizer,
            saleService: failingSaleService,
            expenseService: failingExpenseService,
            tts: failingTts,
          });

          const draft = gatekeeper.buildDraft(transcript, source);

          // Req. 14.1 / 14.2 : le type du brouillon reflète exactement l'intention reconnue.
          expect(draft.kind).toBe(recognition.kind);
          if (recognition.kind === 'sale') {
            expect(draft.kind).toBe('sale'); // Brouillon_Vente
          } else {
            expect(draft.kind).toBe('expense'); // Brouillon_Depense
          }

          // La reconnaissance a bien été pilotée par la couture (transcription + source transmises).
          expect(recognizer.lastTranscript).toBe(transcript);
          expect(recognizer.lastSource).toBe(source);

          // Req. 14.3 : le brouillon est tenu en mémoire et présenté pour validation (aucune écriture).
          expect(gatekeeper.pendingDraft()).toBe(draft);
          expect(draft.rawTranscript).toBe(transcript);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
