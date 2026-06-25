/**
 * @jest-environment node
 *
 * Test d'exemple — Échec de partage WhatsApp (tâche 14.3).
 *
 * Feature: mobile-expo-rewrite. Vérifie le comportement d'échec de
 * {@link InvoiceSharingService} : pour chaque cause d'échec possible (WhatsApp absent,
 * partage interrompu, fournisseur indisponible) — qu'elle soit **signalée** par le
 * fournisseur via `ShareResult` ou levée sous forme d'**exception** — le service renvoie
 * `shared: false` avec un **message d'erreur en français** ET **conserve la facture générée**
 * (`retainedInvoice`) sans la supprimer.
 *
 * **Validates: Requirements 20.5**
 *
 * Logique de la couche Data (`data/whatsapp-provider.ts`) testée avec un `WhatsAppProvider`
 * **simulé** (mock), sans I/O réelle ni réseau. Le test tourne dans le projet Jest « node »
 * (convention `*.node.test.ts` + `@jest-environment node`).
 */
import { describe, it, expect } from '@jest/globals';

import type { Invoice } from '../domain/invoice';
import {
  InvoiceSharingService,
  WHATSAPP_APP_UNAVAILABLE_MESSAGE_FR,
  WHATSAPP_SHARE_CANCELLED_MESSAGE_FR,
  WHATSAPP_PROVIDER_UNAVAILABLE_MESSAGE_FR,
  defaultShareFailureMessageFr,
  type ShareFailureReason,
  type ShareResult,
  type WhatsAppProvider,
} from './whatsapp-provider';

/** Facture valide de référence, déjà générée (point de départ du partage). */
const INVOICE: Invoice = {
  saleId: 'sale-20250115-0001',
  createdAt: 1_736_900_000_000,
  merchantOrStore: 'Boutique Mama Perles — Kinshasa',
  lines: [
    { name: 'Collier perles rouges', qty: 2, unitPriceMinor: 350_000 },
    { name: 'Bracelet wax', qty: 1, unitPriceMinor: 120_000 },
  ],
  totalMinor: 820_000,
  currency: 'CDF',
};

/** Fournisseur simulé qui **signale** un échec via `ShareResult` (sans message). */
function failingProvider(reason: ShareFailureReason): WhatsAppProvider {
  return {
    shareInvoice: async (): Promise<ShareResult> => ({ shared: false, reason }),
  };
}

/** Fournisseur simulé qui **lève une exception** (panne inattendue). */
function throwingProvider(): WhatsAppProvider {
  return {
    shareInvoice: async (): Promise<ShareResult> => {
      throw new Error('WhatsApp indisponible (simulation)');
    },
  };
}

/** Vérifie qu'un message est non vide et rédigé en français (présence d'accents/mots FR). */
function isFrenchMessage(message: string): boolean {
  return (
    typeof message === 'string' &&
    message.trim().length > 0 &&
    /facture est conservée/i.test(message)
  );
}

describe('InvoiceSharingService — échec de partage WhatsApp (Req. 20.5)', () => {
  const cases: ReadonlyArray<{
    readonly reason: ShareFailureReason;
    readonly expectedMessage: string;
  }> = [
    {
      reason: 'app_unavailable',
      expectedMessage: WHATSAPP_APP_UNAVAILABLE_MESSAGE_FR,
    },
    {
      reason: 'cancelled',
      expectedMessage: WHATSAPP_SHARE_CANCELLED_MESSAGE_FR,
    },
    {
      reason: 'provider_unavailable',
      expectedMessage: WHATSAPP_PROVIDER_UNAVAILABLE_MESSAGE_FR,
    },
  ];

  it.each(cases)(
    'cause "%s" signalée : shared=false, message FR par défaut, facture conservée',
    async ({ reason, expectedMessage }) => {
      const service = new InvoiceSharingService(failingProvider(reason));

      const outcome = await service.share(INVOICE);

      expect(outcome.shared).toBe(false);
      if (outcome.shared) {
        throw new Error('Le partage aurait dû échouer.');
      }
      expect(outcome.reason).toBe(reason);
      expect(outcome.message).toBe(expectedMessage);
      expect(outcome.message).toBe(defaultShareFailureMessageFr(reason));
      expect(isFrenchMessage(outcome.message)).toBe(true);
      // La facture générée est conservée à l'identique, jamais supprimée (Req. 20.5).
      expect(outcome.retainedInvoice).toEqual(INVOICE);
    },
  );

  it("conserve le message FR personnalisé fourni par le fournisseur, le cas échéant", async () => {
    const customMessage =
      "WhatsApp n'est pas installé. Installez-le pour partager. La facture est conservée.";
    const provider: WhatsAppProvider = {
      shareInvoice: async (): Promise<ShareResult> => ({
        shared: false,
        reason: 'app_unavailable',
        message: customMessage,
      }),
    };
    const service = new InvoiceSharingService(provider);

    const outcome = await service.share(INVOICE);

    expect(outcome.shared).toBe(false);
    if (outcome.shared) {
      throw new Error('Le partage aurait dû échouer.');
    }
    expect(outcome.message).toBe(customMessage);
    expect(outcome.retainedInvoice).toEqual(INVOICE);
  });

  it("traite une exception du fournisseur comme 'provider_unavailable' et conserve la facture", async () => {
    const service = new InvoiceSharingService(throwingProvider());

    const outcome = await service.share(INVOICE);

    expect(outcome.shared).toBe(false);
    if (outcome.shared) {
      throw new Error('Le partage aurait dû échouer.');
    }
    expect(outcome.reason).toBe('provider_unavailable');
    expect(outcome.message).toBe(WHATSAPP_PROVIDER_UNAVAILABLE_MESSAGE_FR);
    expect(isFrenchMessage(outcome.message)).toBe(true);
    expect(outcome.retainedInvoice).toEqual(INVOICE);
  });

  it('succès nominal : shared=true et la même facture est renvoyée (contraste)', async () => {
    const provider: WhatsAppProvider = {
      shareInvoice: async (): Promise<ShareResult> => ({ shared: true }),
    };
    const service = new InvoiceSharingService(provider);

    const outcome = await service.share(INVOICE);

    expect(outcome.shared).toBe(true);
    if (!outcome.shared) {
      throw new Error('Le partage aurait dû réussir.');
    }
    expect(outcome.invoice).toEqual(INVOICE);
  });
});
