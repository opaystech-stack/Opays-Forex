import '../../../domain/money.dart';

/// Profil pays du référentiel multi-pays (miroir de `common/domain/countries.ts`).
///
/// La TVA et le fuseau horaire sont pilotés par ce référentiel, jamais codés en
/// dur dans le métier (conformité multi-pays, cf. `docs/phase_11_spec.md` §1.3).
class CountryProfile {
  const CountryProfile({
    required this.code,
    required this.name,
    required this.defaultCurrency,
    required this.defaultLocale,
    required this.timezone,
    required this.vatRatePercent,
    required this.taxIdLabel,
  });

  factory CountryProfile.fromJson(Map<String, dynamic> json) => CountryProfile(
        code: json['code'] as String,
        name: json['name'] as String,
        defaultCurrency: currencyFromCode(json['defaultCurrency'] as String),
        defaultLocale: json['defaultLocale'] as String,
        timezone: json['timezone'] as String,
        vatRatePercent: (json['vatRatePercent'] as num).toDouble(),
        taxIdLabel: json['taxIdLabel'] as String,
      );

  /// Code ISO-2 du pays (ex. `CD`, `CI`).
  final String code;
  final String name;
  final Currency defaultCurrency;

  /// Locale par défaut (`fr` ou `en`).
  final String defaultLocale;

  /// Fuseau horaire IANA (ex. `Africa/Kinshasa`).
  final String timezone;
  final double vatRatePercent;
  final String taxIdLabel;

  @override
  bool operator ==(Object other) =>
      other is CountryProfile && other.code == code;

  @override
  int get hashCode => code.hashCode;
}

/// Registre statique des pays cibles (miroir de la table de référence du backend).
///
/// CD / CI / SN / CM / NG / GH. Utilisé hors-ligne ; le backend expose la même
/// liste via `GET /reference/countries`.
const List<CountryProfile> kCountryRegistry = [
  CountryProfile(
    code: 'CD',
    name: 'RD Congo',
    defaultCurrency: Currency.cdf,
    defaultLocale: 'fr',
    timezone: 'Africa/Kinshasa',
    vatRatePercent: 16,
    taxIdLabel: 'NIF',
  ),
  CountryProfile(
    code: 'CI',
    name: "Côte d'Ivoire",
    defaultCurrency: Currency.xof,
    defaultLocale: 'fr',
    timezone: 'Africa/Abidjan',
    vatRatePercent: 18,
    taxIdLabel: 'NCC',
  ),
  CountryProfile(
    code: 'SN',
    name: 'Sénégal',
    defaultCurrency: Currency.xof,
    defaultLocale: 'fr',
    timezone: 'Africa/Dakar',
    vatRatePercent: 18,
    taxIdLabel: 'NINEA',
  ),
  CountryProfile(
    code: 'CM',
    name: 'Cameroun',
    defaultCurrency: Currency.xaf,
    defaultLocale: 'fr',
    timezone: 'Africa/Douala',
    vatRatePercent: 19.25,
    taxIdLabel: 'NIU',
  ),
  CountryProfile(
    code: 'NG',
    name: 'Nigeria',
    defaultCurrency: Currency.ngn,
    defaultLocale: 'en',
    timezone: 'Africa/Lagos',
    vatRatePercent: 7.5,
    taxIdLabel: 'TIN',
  ),
  CountryProfile(
    code: 'GH',
    name: 'Ghana',
    defaultCurrency: Currency.ghs,
    defaultLocale: 'en',
    timezone: 'Africa/Accra',
    vatRatePercent: 15,
    taxIdLabel: 'TIN',
  ),
];

/// Retourne le profil pays correspondant au code ISO-2, ou lève une erreur.
CountryProfile getCountry(String code) {
  for (final c in kCountryRegistry) {
    if (c.code == code.toUpperCase()) return c;
  }
  throw ArgumentError('Pays non supporté: $code');
}
