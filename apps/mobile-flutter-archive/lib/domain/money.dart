/// Money — value object monétaire (miroir Dart du backend).
///
/// Montants en ENTIERS dans la plus petite unité (ex. cents) pour éviter les erreurs
/// d'arrondi des flottants. Doit produire des résultats identiques au backend.
///
/// Devises cibles de l'expansion multi-pays (cf. phase_11_spec §1.1) :
/// USD, CDF, NGN, GHS ont 2 décimales (subdivision 100) ; XOF et XAF n'ont pas de
/// centime (subdivision 1, 0 décimale).
enum Currency { usd, cdf, xof, xaf, ngn, ghs }

/// Toutes les devises supportées (miroir de `SUPPORTED_CURRENCIES`).
const List<Currency> supportedCurrencies = Currency.values;

Currency currencyFromCode(String code) {
  switch (code.toUpperCase()) {
    case 'USD':
      return Currency.usd;
    case 'CDF':
      return Currency.cdf;
    case 'XOF':
      return Currency.xof;
    case 'XAF':
      return Currency.xaf;
    case 'NGN':
      return Currency.ngn;
    case 'GHS':
      return Currency.ghs;
    default:
      throw ArgumentError('Devise non supportée: $code');
  }
}

String currencyCode(Currency c) {
  switch (c) {
    case Currency.usd:
      return 'USD';
    case Currency.cdf:
      return 'CDF';
    case Currency.xof:
      return 'XOF';
    case Currency.xaf:
      return 'XAF';
    case Currency.ngn:
      return 'NGN';
    case Currency.ghs:
      return 'GHS';
  }
}

/// Nombre de décimales (chiffres en unités mineures) de la devise.
/// 0 pour XOF/XAF (pas de centime), 2 sinon.
int minorUnitDigits(Currency c) {
  switch (c) {
    case Currency.xof:
    case Currency.xaf:
      return 0;
    case Currency.usd:
    case Currency.cdf:
    case Currency.ngn:
    case Currency.ghs:
      return 2;
  }
}

/// Formate un montant en unités mineures vers une chaîne lisible, en tenant
/// compte du nombre de décimales de la devise (XOF/XAF sans centime).
/// Ex. `formatMoney(123456, Currency.usd)` ⇒ `"1234.56 USD"`.
String formatMoney(int amountMinor, Currency currency) {
  final digits = minorUnitDigits(currency);
  final code = currencyCode(currency);
  if (digits == 0) {
    return '$amountMinor $code';
  }
  final divisor = digits == 2 ? 100 : 1;
  final negative = amountMinor < 0;
  final abs = amountMinor.abs();
  final major = abs ~/ divisor;
  final minor = abs % divisor;
  final minorStr = minor.toString().padLeft(digits, '0');
  final sign = negative ? '-' : '';
  return '$sign$major.$minorStr $code';
}

class Money {
  const Money._(this.amountMinor, this.currency);

  factory Money.of(int amountMinor, Currency currency) => Money._(amountMinor, currency);

  factory Money.zero(Currency currency) => Money._(0, currency);

  final int amountMinor;
  final Currency currency;

  void _assertSameCurrency(Money other) {
    if (currency != other.currency) {
      throw ArgumentError('Incohérence de devise: $currency vs ${other.currency}');
    }
  }

  Money add(Money other) {
    _assertSameCurrency(other);
    return Money._(amountMinor + other.amountMinor, currency);
  }

  Money subtract(Money other) {
    _assertSameCurrency(other);
    return Money._(amountMinor - other.amountMinor, currency);
  }

  Money multiply(int factor) => Money._(amountMinor * factor, currency);

  /// Ramène à zéro si négatif (un total ne peut pas être négatif).
  Money clampZero() => amountMinor < 0 ? Money._(0, currency) : this;

  @override
  bool operator ==(Object other) =>
      other is Money && other.amountMinor == amountMinor && other.currency == currency;

  @override
  int get hashCode => Object.hash(amountMinor, currency);
}
