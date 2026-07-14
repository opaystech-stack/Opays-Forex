// Partage de facture via WhatsApp — abstraction d'intégration externe (couche Data).
//
// Feature: mobile-expo-rewrite — Phase D (fonctionnalités cœur), tâche 14.1.
// Requirements:
//   - 20.2 : WHEN le commerçant demande le partage d'une facture générée, transmettre cette
//            facture à WhatsApp via l'abstraction WhatsAppProvider.
//   - 20.5 : IF le partage échoue (application WhatsApp absente, partage interrompu par
//            l'utilisateur, ou WhatsAppProvider indisponible), THEN afficher un message
//            d'erreur indiquant l'échec ET conserver la facture générée en local sans la
//            supprimer.
//
// Conception (design.md § Abstractions d'intégration externe) :
//   interface WhatsAppProvider { shareInvoice(invoice: Invoice): Promise<ShareResult>; }
//
// L'abstraction permet de démarrer en OpenWA (prototype de développement) puis de basculer
// vers la WhatsApp Business API officielle (360dialog/Twilio) SANS toucher au métier
// (cf. steering tech.md « Abstractions obligatoires »). Le métier (génération de facture,
// décision d'erreur, conservation locale) ne dépend que de cette interface, jamais d'un
// fournisseur concret : la logique reste donc testable avec un fournisseur simulé (mock).

import type { Invoice } from '../domain/invoice';

/**
 * Cause d'échec du partage WhatsApp (Req. 20.5) :
 *  - `app_unavailable` : l'application WhatsApp est absente de l'appareil ;
 *  - `cancelled` : l'utilisateur a interrompu le partage ;
 *  - `provider_unavailable` : le WhatsAppProvider est indisponible (erreur inattendue incluse).
 */
export type ShareFailureReason =
  | 'app_unavailable'
  | 'cancelled'
  | 'provider_unavailable';

/**
 * Résultat d'un partage tenté par un {@link WhatsAppProvider}.
 *  - `shared: true` : la facture a bien été transmise à WhatsApp ;
 *  - `shared: false` : échec, avec la cause et, le cas échéant, un message FR fourni par le
 *    fournisseur (sinon un message FR par défaut est appliqué par le service).
 */
export type ShareResult =
  | { readonly shared: true }
  | {
      readonly shared: false;
      readonly reason: ShareFailureReason;
      readonly message?: string;
    };

/**
 * Abstraction de partage de facture via WhatsApp (design.md). Une implémentation concrète
 * (OpenWA en prototype, puis WhatsApp Business API en production) encapsule l'I/O réelle ;
 * les tests fournissent un fournisseur simulé.
 */
export interface WhatsAppProvider {
  /** Transmet la facture à WhatsApp (Req. 20.2). Ne jette pas en usage nominal ; signale
   *  l'échec via {@link ShareResult}. Une exception éventuelle est traitée comme
   *  `provider_unavailable` par le service (Req. 20.5). */
  shareInvoice(invoice: Invoice): Promise<ShareResult>;
}

/** Message FR : application WhatsApp absente de l'appareil (Req. 20.5). */
export const WHATSAPP_APP_UNAVAILABLE_MESSAGE_FR =
  "Le partage a échoué : WhatsApp n'est pas installé sur cet appareil. La facture est conservée.";

/** Message FR : partage interrompu par l'utilisateur (Req. 20.5). */
export const WHATSAPP_SHARE_CANCELLED_MESSAGE_FR =
  'Le partage WhatsApp a été interrompu. La facture est conservée.';

/** Message FR : WhatsAppProvider indisponible / erreur inattendue (Req. 20.5). */
export const WHATSAPP_PROVIDER_UNAVAILABLE_MESSAGE_FR =
  "Le partage a échoué : WhatsApp est momentanément indisponible. La facture est conservée.";

/** Message FR par défaut associé à chaque cause d'échec (Req. 20.5). */
export function defaultShareFailureMessageFr(reason: ShareFailureReason): string {
  switch (reason) {
    case 'app_unavailable':
      return WHATSAPP_APP_UNAVAILABLE_MESSAGE_FR;
    case 'cancelled':
      return WHATSAPP_SHARE_CANCELLED_MESSAGE_FR;
    case 'provider_unavailable':
      return WHATSAPP_PROVIDER_UNAVAILABLE_MESSAGE_FR;
  }
}

/**
 * Issue d'une demande de partage par le {@link InvoiceSharingService}.
 *
 * En cas d'échec, la facture générée est **conservée** (`retainedInvoice`) et n'est jamais
 * supprimée (Req. 20.5) : la présentation peut afficher le `message` et proposer un nouvel
 * essai sans régénérer la facture.
 */
export type ShareInvoiceOutcome =
  | { readonly shared: true; readonly invoice: Invoice }
  | {
      readonly shared: false;
      readonly reason: ShareFailureReason;
      readonly message: string;
      /** Facture conservée localement après l'échec (jamais supprimée — Req. 20.5). */
      readonly retainedInvoice: Invoice;
    };

/**
 * Service de partage de facture par WhatsApp (Req. 20.2, 20.5).
 *
 * Responsabilités (et seulement celles-ci) :
 *  1. **Délégation** : transmet la facture à WhatsApp via l'abstraction injectée (Req. 20.2),
 *     sans connaître le fournisseur concret (OpenWA / Business API).
 *  2. **Décision d'erreur + conservation** : sur échec signalé OU exception du fournisseur,
 *     renvoie un message FR et **conserve** la facture (`retainedInvoice`), sans jamais la
 *     supprimer (Req. 20.5).
 *
 * La génération de la facture (Req. 20.1, 20.4) relève du domaine pur
 * (`domain/invoice.ts` → `generateInvoice`) : ce service n'opère que sur une facture déjà
 * générée et valide.
 */
export class InvoiceSharingService {
  constructor(private readonly provider: WhatsAppProvider) {}

  /**
   * Demande le partage d'une facture déjà générée (Req. 20.2).
   *
   * @returns `shared: true` si la transmission a réussi ; sinon `shared: false` avec la cause,
   * un message FR et la facture conservée localement (Req. 20.5).
   */
  async share(invoice: Invoice): Promise<ShareInvoiceOutcome> {
    let result: ShareResult;
    try {
      result = await this.provider.shareInvoice(invoice);
    } catch {
      // Toute exception du fournisseur = indisponibilité : la facture est conservée (Req. 20.5).
      return {
        shared: false,
        reason: 'provider_unavailable',
        message: WHATSAPP_PROVIDER_UNAVAILABLE_MESSAGE_FR,
        retainedInvoice: invoice,
      };
    }

    if (result.shared) {
      return { shared: true, invoice };
    }

    return {
      shared: false,
      reason: result.reason,
      message: result.message ?? defaultShareFailureMessageFr(result.reason),
      retainedInvoice: invoice,
    };
  }
}
