/**
 * Génération de facture — modèle de domaine pur et logique de complétude (sans I/O).
 *
 * Le commerçant génère une facture **à partir des données locales d'une vente confirmée**
 * (Req. 20.1, 20.3), sans dépendre du réseau. La facture contient au minimum : l'identifiant
 * de la vente, la date et l'heure, l'identité du commerçant/magasin, chaque ligne (nom de
 * l'article + quantité + prix unitaire) et le montant total (Req. 20.1).
 *
 * Si une **donnée minimale manque** (articles, quantités, prix, montant total, identité,
 * identifiant ou date), la génération est **bloquée** : aucune facture — même partielle —
 * n'est produite et un message **en français** nomme les données manquantes (Req. 20.4,
 * Property 55).
 *
 * Ce module est volontairement **pur** (aucune écriture, aucun accès réseau, aucun accès à la
 * table des ventes) : il opère sur une vue structurelle minimale d'une vente
 * ({@link InvoiceSaleInput}) à laquelle le modèle `Sale` de la conception (tâche 13.1) est
 * assignable. Le partage via l'abstraction `WhatsAppProvider` relève de la couche Data
 * (`data/whatsapp-provider.ts`). La génération étant une transformation synchrone en mémoire,
 * elle s'exécute très en deçà du budget de 3 secondes (Req. 20.1).
 *
 * Conforme à `Invoice` (design.md § Data Models) :
 *   interface Invoice {
 *     saleId: string; createdAt: number; merchantOrStore: string;
 *     lines: { name: string; qty: number; unitPriceMinor: number }[];
 *     totalMinor: number; currency: string;
 *   }
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 20.1, 20.2, 20.3, 20.4, 20.5
 */

import { isValidAmount, isValidIso4217 } from './money';

/** Quantité maximale d'une ligne de facture (entier positif borné, cohérent OHADA). */
export const INVOICE_MAX_LINE_QTY = 999_999;

/**
 * Ligne de facture (forme métier pure) : nom de l'article, quantité et prix unitaire en
 * **unités mineures entières**. Conforme à `Invoice.lines[]` (design.md).
 */
export interface InvoiceLine {
  /** Nom de l'article (non vide). */
  readonly name: string;
  /** Quantité vendue (entier 1..{@link INVOICE_MAX_LINE_QTY}). */
  readonly qty: number;
  /** Prix unitaire en unités mineures entières (jamais de flottant). */
  readonly unitPriceMinor: number;
}

/**
 * Facture générée à partir d'une vente confirmée (Req. 20.1). Tous les montants sont en
 * **unités mineures entières** + code devise ISO 4217.
 */
export interface Invoice {
  /** Identifiant unique de la vente associée. */
  readonly saleId: string;
  /** Date et heure de la vente (horodatage epoch en millisecondes). */
  readonly createdAt: number;
  /** Identité du commerçant ou du magasin. */
  readonly merchantOrStore: string;
  /** Lignes de la facture (au moins une). */
  readonly lines: readonly InvoiceLine[];
  /** Montant total en unités mineures entières. */
  readonly totalMinor: number;
  /** Code devise ISO 4217 (3 lettres). */
  readonly currency: string;
}

/**
 * Vue structurelle minimale d'une **ligne de vente** nécessaire à la facturation. Le modèle
 * `SaleLine` de la conception (tâche 13.1) lui est assignable : on n'en lit que `productId`,
 * `qty` et `unitPriceMinor`. Le nom de l'article est résolu séparément via
 * {@link ProductNameResolver}, ce qui évite tout couplage à la table produits.
 */
export interface InvoiceSaleLineInput {
  readonly productId: string;
  readonly qty: number;
  readonly unitPriceMinor: number;
}

/**
 * Vue structurelle minimale d'une **vente confirmée** nécessaire à la facturation. Le modèle
 * `Sale` de la conception (tâche 13.1, `data/domain`) lui est assignable — ce module ne
 * dépend donc pas de la table des ventes.
 */
export interface InvoiceSaleInput {
  readonly id: string;
  readonly createdAt: number;
  readonly lines: readonly InvoiceSaleLineInput[];
  readonly totalMinor: number;
  readonly currency: string;
}

/**
 * Résout le **nom d'un article** à partir de son identifiant. Renvoie `null`/`undefined`/`''`
 * si l'article est introuvable : la ligne est alors considérée comme incomplète (Req. 20.4).
 * Fonction pure injectée par l'appelant (alimentée par le catalogue local du magasin actif).
 */
export type ProductNameResolver = (
  productId: string,
) => string | null | undefined;

/** Entrée de la génération de facture. */
export interface InvoiceGenerationInput {
  /** Vente confirmée (vue minimale). */
  readonly sale: InvoiceSaleInput;
  /** Identité du commerçant ou du magasin (Req. 20.1). */
  readonly merchantOrStore: string | null | undefined;
  /** Résolveur du nom d'article par identifiant (Req. 20.1). */
  readonly resolveProductName: ProductNameResolver;
}

/**
 * Résultat de la génération d'une facture (Property 55) :
 *  - `ok: true` : la facture complète est produite ;
 *  - `ok: false` : génération **bloquée**, aucune facture (même partielle), `missing` liste les
 *    données manquantes (libellés FR) et `message` les nomme (Req. 20.4).
 */
export type InvoiceGenerationResult =
  | { readonly ok: true; readonly invoice: Invoice }
  | {
      readonly ok: false;
      readonly missing: readonly string[];
      readonly message: string;
    };

/** Préfixe du message de blocage de génération (Req. 20.4). */
export const INVOICE_INCOMPLETE_MESSAGE_PREFIX =
  'Impossible de générer la facture : données manquantes — ';

/**
 * Construit le message FR nommant les données manquantes (Req. 20.4).
 * @internal
 */
function buildMissingMessage(missing: readonly string[]): string {
  return `${INVOICE_INCOMPLETE_MESSAGE_PREFIX}${missing.join(', ')}.`;
}

/** Une quantité valide est un entier de 1 à {@link INVOICE_MAX_LINE_QTY}. */
function isValidQty(qty: unknown): qty is number {
  return (
    typeof qty === 'number' &&
    Number.isInteger(qty) &&
    qty >= 1 &&
    qty <= INVOICE_MAX_LINE_QTY
  );
}

/** Un horodatage valide est un entier strictement positif (epoch ms). */
function isValidTimestamp(ms: unknown): ms is number {
  return typeof ms === 'number' && Number.isInteger(ms) && ms > 0;
}

/** Une chaîne non vide après suppression des espaces de bordure. */
function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Génère une facture à partir d'une vente confirmée et des données locales (Req. 20.1, 20.3).
 *
 * Vérifie l'intégralité des **données minimales** avant toute construction (Property 55) :
 *  1. identifiant de la vente (non vide) ;
 *  2. date et heure (horodatage valide) ;
 *  3. identité du commerçant/magasin (non vide) ;
 *  4. au moins une ligne, et pour chaque ligne : nom d'article résolu (non vide), quantité
 *     entière 1..{@link INVOICE_MAX_LINE_QTY}, prix unitaire entier valide ;
 *  5. montant total entier valide ;
 *  6. devise ISO 4217 valide.
 *
 * En cas de manque, la génération est **bloquée** : `ok: false` avec la liste des données
 * manquantes et un message FR. **Aucune facture partielle** n'est jamais retournée.
 *
 * Fonction **pure et synchrone** : applicable hors ligne, sans écran de chargement réseau
 * (Req. 20.3) et bien en deçà du budget de 3 s (Req. 20.1).
 */
export function generateInvoice(
  input: InvoiceGenerationInput,
): InvoiceGenerationResult {
  const { sale, merchantOrStore, resolveProductName } = input;
  const missing: string[] = [];

  if (!isNonEmptyString(sale.id)) {
    missing.push("identifiant de la vente");
  }
  if (!isValidTimestamp(sale.createdAt)) {
    missing.push("date et heure de la vente");
  }
  if (!isNonEmptyString(merchantOrStore)) {
    missing.push("identité du commerçant ou du magasin");
  }
  if (!isValidIso4217(sale.currency)) {
    missing.push("devise");
  }
  if (!isValidAmount(sale.totalMinor)) {
    missing.push("montant total");
  }

  const lines: InvoiceLine[] = [];
  if (!Array.isArray(sale.lines) || sale.lines.length === 0) {
    missing.push("articles");
  } else {
    sale.lines.forEach((line, index) => {
      // Numéro de ligne lisible par l'utilisateur (1-indexé).
      const n = index + 1;
      const name = isNonEmptyString(line.productId)
        ? resolveProductName(line.productId)
        : undefined;

      if (!isNonEmptyString(name)) {
        missing.push(`nom de l'article (ligne ${n})`);
      }
      if (!isValidQty(line.qty)) {
        missing.push(`quantité (ligne ${n})`);
      }
      if (!isValidAmount(line.unitPriceMinor)) {
        missing.push(`prix unitaire (ligne ${n})`);
      }

      // On ne construit la ligne que si elle est intégralement valide ; sinon elle est
      // ignorée (aucune facture partielle ne sera retournée puisque `missing` sera non vide).
      if (
        isNonEmptyString(name) &&
        isValidQty(line.qty) &&
        isValidAmount(line.unitPriceMinor)
      ) {
        lines.push({
          name: name.trim(),
          qty: line.qty,
          unitPriceMinor: line.unitPriceMinor,
        });
      }
    });
  }

  if (missing.length > 0) {
    return { ok: false, missing, message: buildMissingMessage(missing) };
  }

  // Toutes les données minimales sont présentes : construction de la facture complète.
  const invoice: Invoice = {
    saleId: sale.id,
    createdAt: sale.createdAt,
    merchantOrStore: (merchantOrStore as string).trim(),
    lines,
    totalMinor: sale.totalMinor,
    currency: sale.currency,
  };
  return { ok: true, invoice };
}
