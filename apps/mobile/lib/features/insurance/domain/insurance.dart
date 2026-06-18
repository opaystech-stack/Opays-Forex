import '../../../domain/money.dart';

/// Types de couverture de micro-assurance (miroir du backend).
enum CoverageType {
  stockDamage,
  theft,
  creditDefault,
  businessInterruption,
}

String coverageTypeWire(CoverageType c) {
  switch (c) {
    case CoverageType.stockDamage:
      return 'STOCK_DAMAGE';
    case CoverageType.theft:
      return 'THEFT';
    case CoverageType.creditDefault:
      return 'CREDIT_DEFAULT';
    case CoverageType.businessInterruption:
      return 'BUSINESS_INTERRUPTION';
  }
}

CoverageType coverageTypeFromWire(String value) {
  switch (value.toUpperCase()) {
    case 'STOCK_DAMAGE':
      return CoverageType.stockDamage;
    case 'THEFT':
      return CoverageType.theft;
    case 'CREDIT_DEFAULT':
      return CoverageType.creditDefault;
    case 'BUSINESS_INTERRUPTION':
      return CoverageType.businessInterruption;
    default:
      throw ArgumentError('Type de couverture inconnu: $value');
  }
}

/// Libellé lisible (FR) d'un type de couverture.
String coverageTypeLabel(CoverageType c) {
  switch (c) {
    case CoverageType.stockDamage:
      return 'Dommages au stock';
    case CoverageType.theft:
      return 'Vol';
    case CoverageType.creditDefault:
      return 'Défaut de crédit';
    case CoverageType.businessInterruption:
      return "Interruption d'activité";
  }
}

/// Produit d'assurance du catalogue (réponse de `GET /insurance/products`).
class InsuranceProduct {
  const InsuranceProduct({
    required this.code,
    required this.name,
    required this.coverageType,
    required this.currency,
    required this.baseRateMicro,
    required this.minPremiumMinor,
    required this.active,
  });

  factory InsuranceProduct.fromJson(Map<String, dynamic> json) =>
      InsuranceProduct(
        code: json['code'] as String,
        name: json['name'] as String,
        coverageType: coverageTypeFromWire(json['coverageType'] as String),
        currency: currencyFromCode(json['currency'] as String? ?? 'USD'),
        baseRateMicro: json['baseRateMicro'] as int,
        minPremiumMinor: json['minPremiumMinor'] as int,
        active: json['active'] as bool? ?? true,
      );

  final String code;
  final String name;
  final CoverageType coverageType;
  final Currency currency;
  final int baseRateMicro;
  final int minPremiumMinor;
  final bool active;
}

/// Statut d'une police d'assurance (miroir du backend).
enum PolicyStatus { quoted, active, lapsed, cancelled }

PolicyStatus policyStatusFromWire(String value) {
  switch (value.toUpperCase()) {
    case 'QUOTED':
      return PolicyStatus.quoted;
    case 'ACTIVE':
      return PolicyStatus.active;
    case 'LAPSED':
      return PolicyStatus.lapsed;
    case 'CANCELLED':
      return PolicyStatus.cancelled;
    default:
      throw ArgumentError('Statut de police inconnu: $value');
  }
}

/// Police d'assurance souscrite (réponse de `POST /insurance/policies`).
class InsurancePolicy {
  const InsurancePolicy({
    required this.id,
    required this.productCode,
    required this.coverageType,
    required this.currency,
    required this.insuredAmountMinor,
    required this.premiumMinor,
    required this.termDays,
    required this.status,
    required this.createdAt,
  });

  factory InsurancePolicy.fromJson(Map<String, dynamic> json) =>
      InsurancePolicy(
        id: json['id'] as String,
        productCode: json['productCode'] as String,
        coverageType: coverageTypeFromWire(json['coverageType'] as String),
        currency: currencyFromCode(json['currency'] as String? ?? 'USD'),
        insuredAmountMinor: json['insuredAmountMinor'] as int,
        premiumMinor: json['premiumMinor'] as int,
        termDays: json['termDays'] as int,
        status: policyStatusFromWire(json['status'] as String),
        createdAt: DateTime.parse(json['createdAt'] as String),
      );

  final String id;
  final String productCode;
  final CoverageType coverageType;
  final Currency currency;
  final int insuredAmountMinor;
  final int premiumMinor;
  final int termDays;
  final PolicyStatus status;
  final DateTime createdAt;
}
