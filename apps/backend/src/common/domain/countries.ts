/**
 * Registre pays — logique pure. Pilote devise, locale, fuseau et TVA par pays (jamais en dur
 * dans le métier). Conformité multi-pays Afrique de l'Ouest/Centrale.
 */
import { Currency } from './money';

export interface CountryProfile {
  /** Code ISO-3166-1 alpha-2. */
  code: string;
  name: string;
  defaultCurrency: Currency;
  defaultLocale: 'fr' | 'en';
  /** Fuseau horaire IANA. */
  timezone: string;
  /** Taux de TVA en pourcentage (peut être fractionnaire, ex. 19.25). */
  vatRatePercent: number;
  /** Libellé local de l'identifiant fiscal. */
  taxIdLabel: string;
}

const COUNTRIES: readonly CountryProfile[] = [
  {
    code: 'CD',
    name: 'RD Congo',
    defaultCurrency: 'CDF',
    defaultLocale: 'fr',
    timezone: 'Africa/Kinshasa',
    vatRatePercent: 16,
    taxIdLabel: 'NIF',
  },
  {
    code: 'CI',
    name: "Côte d'Ivoire",
    defaultCurrency: 'XOF',
    defaultLocale: 'fr',
    timezone: 'Africa/Abidjan',
    vatRatePercent: 18,
    taxIdLabel: 'NCC',
  },
  {
    code: 'SN',
    name: 'Sénégal',
    defaultCurrency: 'XOF',
    defaultLocale: 'fr',
    timezone: 'Africa/Dakar',
    vatRatePercent: 18,
    taxIdLabel: 'NINEA',
  },
  {
    code: 'CM',
    name: 'Cameroun',
    defaultCurrency: 'XAF',
    defaultLocale: 'fr',
    timezone: 'Africa/Douala',
    vatRatePercent: 19.25,
    taxIdLabel: 'NIU',
  },
  {
    code: 'NG',
    name: 'Nigeria',
    defaultCurrency: 'NGN',
    defaultLocale: 'en',
    timezone: 'Africa/Lagos',
    vatRatePercent: 7.5,
    taxIdLabel: 'TIN',
  },
  {
    code: 'GH',
    name: 'Ghana',
    defaultCurrency: 'GHS',
    defaultLocale: 'en',
    timezone: 'Africa/Accra',
    vatRatePercent: 15,
    taxIdLabel: 'TIN',
  },
];

/** Liste complète des profils pays supportés. */
export function listCountries(): CountryProfile[] {
  return COUNTRIES.map((c) => ({ ...c }));
}

/** Profil d'un pays par code ISO-2 (insensible à la casse) ; erreur si inconnu. */
export function getCountry(code: string): CountryProfile {
  const found = COUNTRIES.find((c) => c.code === code.toUpperCase());
  if (!found) {
    throw new Error(`Pays non supporté: ${code}`);
  }
  return { ...found };
}

/**
 * Montant de TVA en unités mineures pour une base donnée, arrondi demi-supérieur déterministe.
 * `vatRatePercent` peut être fractionnaire (ex. 19.25, 7.5) — pris en compte au centième de point.
 */
export function vatAmountMinor(baseMinor: number, vatRatePercent: number): number {
  if (!Number.isInteger(baseMinor) || baseMinor < 0) {
    throw new Error('vatAmountMinor: baseMinor doit être un entier >= 0');
  }
  if (typeof vatRatePercent !== 'number' || vatRatePercent < 0 || !Number.isFinite(vatRatePercent)) {
    throw new Error('vatAmountMinor: vatRatePercent invalide');
  }
  // Points de base au centième près : 19.25% → 1925 ; 7.5% → 750 ; 18% → 1800.
  const basisHundredths = Math.round(vatRatePercent * 100);
  // vat = baseMinor × (basisHundredths / 10000), arrondi demi-supérieur.
  const numerator = BigInt(baseMinor) * BigInt(basisHundredths);
  const denominator = 10000n;
  const shifted = numerator * 2n + denominator;
  return Number(shifted / (denominator * 2n));
}
