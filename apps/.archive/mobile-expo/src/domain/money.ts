/**
 * Objet valeur monétaire et validateurs transverses (domaine pur, sans I/O).
 *
 * Conformité OHADA : tous les montants sont exprimés en **unités mineures
 * entières** (ex. centimes) associées à un **code devise ISO 4217**, jamais en
 * nombre à virgule flottante. Toute arithmétique est restreinte à une devise
 * unique (cf. design.md « Décisions de conception notables » §2).
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 10.4, 10.5, 12.2, 12.3, 22.4, 22.5
 */

/**
 * Montant minimal autorisé en unités mineures (entier strictement positif).
 */
export const MIN_AMOUNT_MINOR = 1;

/**
 * Montant maximal autorisé en unités mineures.
 *
 * Plafond métier 999 999 999 999, très inférieur à `Number.MAX_SAFE_INTEGER`
 * (≈ 9 × 10¹⁵), ce qui garantit l'exactitude des entiers manipulés.
 */
export const MAX_AMOUNT_MINOR = 999_999_999_999;

/**
 * Objet valeur monétaire immuable.
 *
 * - `amountMinor` : entier dans l'intervalle [1, 999 999 999 999], jamais un
 *   flottant.
 * - `currency` : code devise ISO 4217 à 3 lettres (ex. « CDF », « USD »).
 */
export interface Money {
  readonly amountMinor: number;
  readonly currency: string;
}

/**
 * Ensemble des codes devises ISO 4217 reconnus par l'application.
 *
 * Source : norme ISO 4217 (codes alphabétiques actifs). La liste couvre les
 * devises pertinentes pour OpaysBiz (RDC + commerce transfrontalier) :
 *  - CDF : Franc congolais (devise principale du marché RDC) ;
 *  - USD : Dollar américain (largement utilisé en RDC) ;
 *  - EUR : Euro ;
 *  - les principales devises régionales d'Afrique (XAF, XOF, ZAR, RWF, UGX,
 *    TZS, KES, ZMW, AOA, NGN, GHS, ETB, BIF) et internationales de référence
 *    (GBP, JPY, CNY, CHF, CAD, AUD, INR, AED) utiles aux imports.
 *
 * Les montants ne sont acceptés que si leur code appartient à cet ensemble.
 */
const KNOWN_ISO_4217_CODES: ReadonlySet<string> = new Set<string>([
  // Devises prioritaires OpaysBiz / RDC
  'CDF', // Franc congolais
  'USD', // Dollar américain
  'EUR', // Euro
  // Devises régionales africaines
  'XAF', // Franc CFA (BEAC)
  'XOF', // Franc CFA (BCEAO)
  'ZAR', // Rand sud-africain
  'RWF', // Franc rwandais
  'UGX', // Shilling ougandais
  'TZS', // Shilling tanzanien
  'KES', // Shilling kényan
  'ZMW', // Kwacha zambien
  'AOA', // Kwanza angolais
  'NGN', // Naira nigérian
  'GHS', // Cedi ghanéen
  'ETB', // Birr éthiopien
  'BIF', // Franc burundais
  // Devises internationales de référence (imports)
  'GBP', // Livre sterling
  'JPY', // Yen japonais
  'CNY', // Yuan renminbi
  'CHF', // Franc suisse
  'CAD', // Dollar canadien
  'AUD', // Dollar australien
  'INR', // Roupie indienne
  'AED', // Dirham des Émirats arabes unis
]);

/**
 * Motif d'un code devise ISO 4217 : exactement 3 lettres latines majuscules.
 */
const ISO_4217_PATTERN = /^[A-Z]{3}$/;

/**
 * Valide un montant en unités mineures.
 *
 * @returns `true` si `n` est un entier (jamais un flottant) compris entre
 * {@link MIN_AMOUNT_MINOR} et {@link MAX_AMOUNT_MINOR} inclus.
 *
 * Requirements: 10.4, 10.5, 12.2, 12.3, 22.4
 */
export function isValidAmount(n: number): boolean {
  return (
    Number.isInteger(n) && n >= MIN_AMOUNT_MINOR && n <= MAX_AMOUNT_MINOR
  );
}

/**
 * Valide un code devise ISO 4217.
 *
 * @returns `true` si `code` est une chaîne de 3 lettres majuscules
 * appartenant à l'ensemble des codes ISO 4217 connus.
 *
 * Requirements: 10.4, 12.2, 22.4
 */
export function isValidIso4217(code: string): boolean {
  return ISO_4217_PATTERN.test(code) && KNOWN_ISO_4217_CODES.has(code);
}

/**
 * Additionne deux montants monétaires de **même devise**.
 *
 * @throws {Error} si les devises diffèrent — l'arithmétique inter-devises est
 * interdite (cf. OHADA, design.md §2).
 *
 * Requirements: 22.5
 */
export function addMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) {
    throw new Error(
      `Addition inter-devises interdite : ${a.currency} ≠ ${b.currency}`,
    );
  }
  return {
    amountMinor: a.amountMinor + b.amountMinor,
    currency: a.currency,
  };
}

/* -------------------------------------------------------------------------- *
 * Extension Coquille_Maps — montants OHADA NON signés (formatage & arithmétique)
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 15.1, 15.2, 15.3
 *
 * La Coquille_Maps ne stocke/transporte jamais de flottant ni de montant
 * négatif. Tout montant est un entier en unités mineures **non signé** (≥ 0,
 * plage 0..999 999 999 999). Le **signe n'est jamais porté par la valeur** : le
 * sens d'une opération (remboursement, correction, débit/crédit, entrée/sortie)
 * est porté par un **indicateur de type distinct** ({@link MoneyDirection}),
 * jamais par un montant négatif (Req. 15.1-15.3).
 *
 * Note de compatibilité : le validateur historique {@link isValidAmount} rejette
 * la valeur 0 (montant **strictement positif**, ≥ 1) et reste inchangé pour ne
 * pas régresser les tests existants (Req. 16.1). Le nouveau modèle OHADA non
 * signé admet la valeur 0 (ex. solde nul, résultat d'une soustraction exacte) ;
 * il s'appuie donc sur {@link isValidAmountMinor} (≥ 0), tandis que la borne
 * haute {@link AMOUNT_MINOR_MAX} coïncide avec {@link MAX_AMOUNT_MINOR}.
 * -------------------------------------------------------------------------- */

/** Borne basse représentable des montants en unités mineures, **non signée** (≥ 0, Req. 15.1). */
export const AMOUNT_MINOR_MIN = 0;

/**
 * Borne haute représentable des montants en unités mineures (Req. 15.1).
 *
 * Identique à {@link MAX_AMOUNT_MINOR} (999 999 999 999), très inférieure à
 * `Number.MAX_SAFE_INTEGER`, ce qui garantit l'exactitude des entiers manipulés.
 */
export const AMOUNT_MINOR_MAX = MAX_AMOUNT_MINOR;

/**
 * Sens d'une opération monétaire, porté **séparément** du montant (jamais via le
 * signe de la valeur — Req. 15.1, 15.3, 15.4).
 *
 *  - `DEBIT` / `CREDIT` : sens comptable d'une écriture ;
 *  - `IN` / `OUT`       : sens d'un mouvement de caisse / de stock.
 */
export type MoneyDirection = 'DEBIT' | 'CREDIT' | 'IN' | 'OUT';

/**
 * Valide un montant en unités mineures selon le modèle OHADA **non signé**.
 *
 * @returns `true` **si et seulement si** `n` est un entier (jamais un flottant,
 * jamais `NaN`/`Infinity`) compris dans la plage **non signée**
 * [{@link AMOUNT_MINOR_MIN}, {@link AMOUNT_MINOR_MAX}] (0 inclus). Toute valeur
 * fractionnaire, non numérique, négative ou hors plage est rejetée (Req. 15.1,
 * 15.4).
 *
 * Contrairement à {@link isValidAmount} (≥ 1), ce validateur **admet 0**.
 */
export function isValidAmountMinor(n: number): boolean {
  return (
    Number.isInteger(n) && n >= AMOUNT_MINOR_MIN && n <= AMOUNT_MINOR_MAX
  );
}

/**
 * Formate un entier **non signé** (≥ 0) en unités mineures en chaîne
 * d'affichage, en **préservant à l'identique la valeur entière source** : la
 * chaîne produite contient exactement les chiffres de `amountMinor` (groupés par
 * milliers à l'aide d'espaces insécables fines), suivis du code devise. Aucune
 * conversion en flottant, aucun arrondi (Req. 15.2).
 *
 * @throws {Error} si `amountMinor` n'est pas un montant non signé valide
 * ({@link isValidAmountMinor}) ou si `currency` n'est pas un code ISO 4217 connu.
 */
export function formatAmountMinor(amountMinor: number, currency: string): string {
  if (!isValidAmountMinor(amountMinor)) {
    throw new Error(
      `Montant invalide (entier non signé en unités mineures requis, 0..${AMOUNT_MINOR_MAX}) : ${amountMinor}`,
    );
  }
  if (!isValidIso4217(currency)) {
    throw new Error(`Code devise ISO 4217 invalide : ${currency}`);
  }
  // Groupement par milliers à partir de la représentation décimale entière, sans
  // jamais convertir en flottant : on opère sur la chaîne de chiffres elle-même.
  const digits = amountMinor.toString();
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202F');
  return `${grouped}\u00A0${currency}`;
}

/**
 * Soustraction de deux montants de **même devise**, résultat entier **non signé**.
 *
 * @throws {Error} si les devises diffèrent (arithmétique inter-devises interdite,
 * cf. OHADA) **ou** si le résultat passerait sous zéro — un montant négatif n'est
 * jamais stocké (le sens débit/crédit relève de {@link MoneyDirection}, Req. 15.3).
 */
export function subMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) {
    throw new Error(
      `Soustraction inter-devises interdite : ${a.currency} ≠ ${b.currency}`,
    );
  }
  const result = a.amountMinor - b.amountMinor;
  if (result < 0) {
    throw new Error(
      `Soustraction produisant un montant négatif interdite (${a.amountMinor} - ${b.amountMinor}). ` +
        `Le sens d'une opération doit être porté par un MoneyDirection, jamais par le signe.`,
    );
  }
  return { amountMinor: result, currency: a.currency };
}

/**
 * Multiplication d'un montant par une **quantité entière ≥ 0**, résultat entier
 * **non signé** sans arrondi (Req. 15.3).
 *
 * @throws {Error} si `qty` n'est pas un entier ≥ 0.
 */
export function mulMoney(a: Money, qty: number): Money {
  if (!Number.isInteger(qty) || qty < 0) {
    throw new Error(
      `Quantité invalide (entier ≥ 0 requis) pour la multiplication d'un montant : ${qty}`,
    );
  }
  return { amountMinor: a.amountMinor * qty, currency: a.currency };
}
