import '../../../core/network/api_client.dart';
import '../../../domain/money.dart';
import '../domain/insurance.dart';

/// Couche data de la micro-assurance.
///
/// Offline-first : tente l'appel REST puis retombe sur un catalogue / devis
/// déterministe local si le réseau est indisponible. Les montants restent en
/// unités mineures entières (conformité OHADA, anti-flottant).
class InsuranceRepository {
  InsuranceRepository(this._api);

  final ApiClient _api;

  /// Catalogue des produits — `GET /insurance/products`.
  Future<List<InsuranceProduct>> fetchProducts() async {
    try {
      final res =
          await _api.dio.get<List<dynamic>>('/insurance/products');
      return (res.data ?? const [])
          .cast<Map<String, dynamic>>()
          .map(InsuranceProduct.fromJson)
          .toList();
    } on Exception {
      return _stubProducts();
    }
  }

  /// Souscription d'une police — `POST /insurance/policies`.
  Future<InsurancePolicy> subscribe({
    required InsuranceProduct product,
    required int insuredAmountMinor,
    required int termDays,
  }) async {
    try {
      final res = await _api.dio.post<Map<String, dynamic>>(
        '/insurance/policies',
        data: {
          'productCode': product.code,
          'insuredAmountMinor': insuredAmountMinor,
          'termDays': termDays,
        },
      );
      return InsurancePolicy.fromJson(res.data ?? const {});
    } on Exception {
      return _stubPolicy(product, insuredAmountMinor, termDays);
    }
  }

  /// Polices du tenant — `GET /insurance/policies`.
  Future<List<InsurancePolicy>> listPolicies() async {
    try {
      final res =
          await _api.dio.get<List<dynamic>>('/insurance/policies');
      return (res.data ?? const [])
          .cast<Map<String, dynamic>>()
          .map(InsurancePolicy.fromJson)
          .toList();
    } on Exception {
      return const [];
    }
  }

  /// Prime déterministe locale (miroir simplifié de `quotePremiumMinor`).
  ///
  /// prime = insuredAmount × baseRate × (termDays / 365), bornée au plancher.
  /// Le `riskFactor` (dépendant du tenant) est appliqué côté backend ; le stub
  /// hors-ligne neutralise ce facteur à 1.0.
  int quotePremiumMinor({
    required InsuranceProduct product,
    required int insuredAmountMinor,
    required int termDays,
  }) {
    if (insuredAmountMinor <= 0 || termDays <= 0) {
      throw ArgumentError('Montant assuré et durée doivent être > 0');
    }
    final raw = insuredAmountMinor *
        product.baseRateMicro *
        termDays /
        (1000000 * 365);
    final premium = raw.floor();
    return premium < product.minPremiumMinor ? product.minPremiumMinor : premium;
  }

  List<InsuranceProduct> _stubProducts() => const [
        InsuranceProduct(
          code: 'STOCK_BASIC',
          name: 'Protection stock',
          coverageType: CoverageType.stockDamage,
          currency: Currency.usd,
          baseRateMicro: 20000, // 2,0 %
          minPremiumMinor: 500,
          active: true,
        ),
        InsuranceProduct(
          code: 'THEFT_BASIC',
          name: 'Protection vol',
          coverageType: CoverageType.theft,
          currency: Currency.usd,
          baseRateMicro: 30000, // 3,0 %
          minPremiumMinor: 800,
          active: true,
        ),
        InsuranceProduct(
          code: 'CREDIT_GUARD',
          name: 'Garantie crédit client',
          coverageType: CoverageType.creditDefault,
          currency: Currency.usd,
          baseRateMicro: 50000, // 5,0 %
          minPremiumMinor: 1000,
          active: true,
        ),
      ];

  InsurancePolicy _stubPolicy(
    InsuranceProduct product,
    int insuredAmountMinor,
    int termDays,
  ) {
    final premium = quotePremiumMinor(
      product: product,
      insuredAmountMinor: insuredAmountMinor,
      termDays: termDays,
    );
    return InsurancePolicy(
      id: 'local-${DateTime.now().microsecondsSinceEpoch}',
      productCode: product.code,
      coverageType: product.coverageType,
      currency: product.currency,
      insuredAmountMinor: insuredAmountMinor,
      premiumMinor: premium,
      termDays: termDays,
      status: PolicyStatus.active,
      createdAt: DateTime.now().toUtc(),
    );
  }
}
