/**
 * Money — value object monétaire.
 *
 * Les montants sont manipulés en ENTIERS dans la plus petite unité (ex. cents) pour éviter
 * les erreurs d'arrondi des flottants binaires (règle OHADA / steering finance).
 */
export type Currency = 'USD' | 'CDF';

export const SUPPORTED_CURRENCIES: readonly Currency[] = ['USD', 'CDF'];

export class Money {
  private constructor(
    public readonly amountMinor: number,
    public readonly currency: Currency,
  ) {}

  static of(amountMinor: number, currency: Currency): Money {
    if (!Number.isInteger(amountMinor)) {
      throw new Error('Money.amountMinor doit être un entier (plus petite unité)');
    }
    if (!SUPPORTED_CURRENCIES.includes(currency)) {
      throw new Error(`Devise non supportée: ${currency}`);
    }
    return new Money(amountMinor, currency);
  }

  static zero(currency: Currency): Money {
    return Money.of(0, currency);
  }

  private assertSameCurrency(other: Money): void {
    if (this.currency !== other.currency) {
      throw new Error(`Incohérence de devise: ${this.currency} vs ${other.currency}`);
    }
  }

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amountMinor + other.amountMinor, this.currency);
  }

  subtract(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amountMinor - other.amountMinor, this.currency);
  }

  /** Multiplie par une quantité entière (ex. prix unitaire × quantité). */
  multiply(factor: number): Money {
    if (!Number.isInteger(factor)) {
      throw new Error('Money.multiply attend un facteur entier (quantité)');
    }
    return new Money(this.amountMinor * factor, this.currency);
  }

  /** Ramène à zéro si négatif (un total ne peut pas être négatif). */
  clampZero(): Money {
    return this.amountMinor < 0 ? Money.zero(this.currency) : this;
  }

  isNegative(): boolean {
    return this.amountMinor < 0;
  }

  equals(other: Money): boolean {
    return this.currency === other.currency && this.amountMinor === other.amountMinor;
  }
}
