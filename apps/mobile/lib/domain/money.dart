/// Money — value object monétaire (miroir Dart du backend).
///
/// Montants en ENTIERS dans la plus petite unité (ex. cents) pour éviter les erreurs
/// d'arrondi des flottants. Doit produire des résultats identiques au backend.
enum Currency { usd, cdf }

Currency currencyFromCode(String code) {
  switch (code.toUpperCase()) {
    case 'USD':
      return Currency.usd;
    case 'CDF':
      return Currency.cdf;
    default:
      throw ArgumentError('Devise non supportée: $code');
  }
}

String currencyCode(Currency c) => c == Currency.usd ? 'USD' : 'CDF';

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
