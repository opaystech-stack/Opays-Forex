/**
 * @jest-environment node
 *
 * Test d'exemple — Échec de partage WhatsApp (tâche 14.3).
 *
 * Feature: mobile-expo-rewrite — Phase D, tâche 14.3 (test d'exemple, non PBT).
 *
 * Vérifie le comportement d'erreur d'`InvoiceSharingService` face aux trois causes d'échec de
 * partage (Req. 20.5) :
 *   - application WhatsApp absente de l'appareil (`app_unavailable`) ;
 *   - partage interrompu par l'utilisateur (`cancelled`) ;
 *   - WhatsAppProvider indisponible (`provider_unavailable`), y compris lorsqu'il **jette**.
 *
 * Pour chaque cause, on s'assure que le service :
 *   1. renvoie `shared: false` avec la cause attendue ;
 *   2. fournit un message d'erreur **en français** ;
 *   3. **conserve** la facture générée (`retainedInvoice`) — identique, jamais supprimée
 *      ni mutée.
 *
 * Logique pure du domaine + abstraction (`InvoiceSharingService`, src/data/whatsapp-provider.ts)
 * pilotée par un fournisseur simulé (mock) — aucune I/O réelle. Tourne dans le projet Jest
 * « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * **Validates: Requirements 20.5**
 */
import { describe, it, expect } from '@jest/globals';

import type { Invoice } from '../domain/invoice';
import {
  InvoiceSharingService,
  WHATSAPP_APP_UNAVAILABLE_MESSAGE_FR,
  WHATSAPP_PROVIDER_UNAVAILABLE_MESSAGE_FR,
  WHATSAPP_SHARE_CANCELLED_MESSAGE_FR,
  defaultShareFailureMessageFr,
  type ShareFailureReason,
  type ShareResult,
  type WhatsAppProvider,
} from './whatsapp-provider';

/** Facture générée et valide servant de référence à conserver après échec. */
const INVOICE: Invoice = Object.freeze({
  saleId: 'sale-001',
  createdAt: 1_726_000_000_000,
  merchantOrStore: 'Boutique Tshala — Gombe',
  lines: Object.freeze([
    Object.freeze({ name: 'Pagne wax 6 yards', qty: 2, unitPriceMinor: 4_500_000 }),
    Object.freeze({ name: 'Foulard assorti', qty: 1, unitPriceMinor: 1_200_000 }),
  ]),
  totalMinor: 10_200_000,
  currency: 'CDF',
}) as Invoice;

/** Fournisseur simulé qui renvoie un échec donné (sans message fourni → message FR par défaut). */
function failingProvider(reason: ShareFailureReason): WhatsAppProvider {
  return {
    shareInvoice: async (): Promise<ShareResult> => ({ shared: false, reason }),
  };
}

/** Fournisseur simulé qui **jette** : assimilé à `provider_unavailable` (Req. 20.5). */
function throwingProvider(): WhatsAppProvider {
  return {
    shareInvoice: async (): Promise<ShareResult> => {
      throw new Error('réseau WhatsApp injoignable');
    },
  };
}

describe("Échec de partage WhatsApp — message FR + conservation de la facture (Req. 20.5)", () => {
  const cases: ReadonlyArray<{
    readonly title: string;
    readonly reason: ShareFailureReason;
    readonly message: string;
  }> = [
    {
      title: 'application WhatsApp absente',
      reason: 'app_unavailable',
      message: WHATSAPP_APP_UNAVAILABLE_MESSAGE_FR,
    },
    {
      title: "partage interrompu par l'utilisateur",
      reason: 'cancelled',
      message: WHATSAPP_SHARE_CANCELLED_MESSAGE_FR,
    },
    {
      title: 'WhatsAppProvider indisponible',
      reason: 'provider_unavailable',
      message: WHATSAPP_PROVIDER_UNAVAILABLE_MESSAGE_FR,
    },
  ];

  it.each(cases)(
    'renvoie un message FR et conserve la facture quand $title',
    async ({ reason, message }) => {
      const service = new InvoiceSharingService(failingProvider(reason));

      const outcome = await service.share(INVOICE);

      expect(outcome.shared).toBe(false);
      if (outcome.shared) {
        throw new Error('attendu : échec de partage');
      }

      expect(outcome.reason).toBe(reason);
      // Message d'erreur en français, cohérent avec la cause.
      expect(outcome.message).toBe(message);
      expect(outcome.message).toBe(defaultShareFailureMessageFr(reason));
      // La facture est conservée à l'identique (jamais supprimée ni mutée).
      expect(outcome.retainedInvoice).toBe(INVOICE);
      expect(outcome.retainedInvoice).toEqual(INVOICE);
    },
  );

  it('traite une exception du fournisseur comme une indisponibilité et conserve la facture', async () => {
    const service = new InvoiceSharingService(throwingProvider());

    const outcome = await service.share(INVOICE);

    expect(outcome.shared).toBe(false);
    if (outcome.shared) {
      throw new Error('attendu : échec de partage');
    }

    expect(outcome.reason).toBe('provider_unavailable');
    expect(outcome.message).toBe(WHATSAPP_PROVIDER_UNAVAILABLE_MESSAGE_FR);
    expect(outcome.retainedInvoice).toBe(INVOICE);
    expect(outcome.retainedInvoice).toEqual(INVOICE);
  });

  it("privilégie le message FR fourni par le fournisseur lorsqu'il en propose un", async () => {
    const providerMessage = "Le partage a échoué : WhatsApp a refusé la pièce jointe. La facture est conservée.";
    const provider: WhatsAppProvider = {
      shareInvoice: async (): Promise<ShareResult> => ({
        shared: false,
        reason: 'provider_unavailable',
        message: providerMessage,
      }),
    };
    const service = new InvoiceSharingService(provider);

    const outcome = await service.share(INVOICE);

    expect(outcome.shared).toBe(false);
    if (outcome.shared) {
      throw new Error('attendu : échec de partage');
    }

    expect(outcome.message).toBe(providerMessage);
    // La facture reste conservée quoi qu'il arrive (Req. 20.5).
    expect(outcome.retainedInvoice).toBe(INVOICE);
  });
});
