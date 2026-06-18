import '../../../domain/money.dart';

/// Facteur explicable contribuant au score de crédit (miroir du backend).
///
/// Le scoring IA d'OpaysBiz est **déterministe et explicable** : chaque facteur
/// expose son poids (`impact`) et sa valeur normalisée (`value`) dans `[0, 1]`.
class CreditFactor {
  const CreditFactor({
    required this.name,
    required this.impact,
    required this.value,
  });

  factory CreditFactor.fromJson(Map<String, dynamic> json) => CreditFactor(
        name: json['name'] as String,
        impact: (json['impact'] as num).toDouble(),
        value: (json['value'] as num).toDouble(),
      );

  final String name;
  final double impact;
  final double value;

  @override
  bool operator ==(Object other) =>
      other is CreditFactor &&
      other.name == name &&
      other.impact == impact &&
      other.value == value;

  @override
  int get hashCode => Object.hash(name, impact, value);
}

/// Bande de risque dérivée du grade (miroir du backend).
enum RiskBand { low, medium, high }

RiskBand riskBandFromWire(String value) {
  switch (value.toLowerCase()) {
    case 'low':
      return RiskBand.low;
    case 'medium':
      return RiskBand.medium;
    case 'high':
      return RiskBand.high;
    default:
      throw ArgumentError('Bande de risque inconnue: $value');
  }
}

/// Score de crédit courant du tenant (réponse de `GET /credit-scoring/score`).
class CreditScore {
  const CreditScore({
    required this.score,
    required this.grade,
    required this.riskBand,
    required this.maxLoanMinor,
    required this.recommendedTermDays,
    required this.currency,
    required this.factors,
  });

  factory CreditScore.fromJson(Map<String, dynamic> json) => CreditScore(
        score: json['score'] as int,
        grade: json['grade'] as String,
        riskBand: riskBandFromWire(json['risk_band'] as String? ?? 'high'),
        maxLoanMinor: json['max_loan_minor'] as int,
        recommendedTermDays: json['recommended_term_days'] as int,
        currency: currencyFromCode(json['currency'] as String? ?? 'USD'),
        factors: (json['factors'] as List<dynamic>? ?? const [])
            .cast<Map<String, dynamic>>()
            .map(CreditFactor.fromJson)
            .toList(),
      );

  final int score;
  final String grade;
  final RiskBand riskBand;
  final int maxLoanMinor;
  final int recommendedTermDays;
  final Currency currency;
  final List<CreditFactor> factors;
}

/// Statut d'une demande de micro-crédit (miroir du backend).
enum LoanStatus { scored, approved, rejected, disbursed }

LoanStatus loanStatusFromWire(String value) {
  switch (value.toUpperCase()) {
    case 'SCORED':
      return LoanStatus.scored;
    case 'APPROVED':
      return LoanStatus.approved;
    case 'REJECTED':
      return LoanStatus.rejected;
    case 'DISBURSED':
      return LoanStatus.disbursed;
    default:
      throw ArgumentError('Statut de demande inconnu: $value');
  }
}

/// Demande de micro-crédit (réponse de `POST /credit-scoring/applications`).
class LoanApplication {
  const LoanApplication({
    required this.id,
    required this.requestedAmountMinor,
    required this.currency,
    required this.score,
    required this.grade,
    required this.maxLoanMinor,
    required this.recommendedTermDays,
    required this.status,
    required this.factors,
    required this.createdAt,
  });

  factory LoanApplication.fromJson(Map<String, dynamic> json) => LoanApplication(
        id: json['id'] as String,
        requestedAmountMinor: json['requestedAmountMinor'] as int,
        currency: currencyFromCode(json['currency'] as String? ?? 'USD'),
        score: json['score'] as int,
        grade: json['grade'] as String,
        maxLoanMinor: json['maxLoanMinor'] as int,
        recommendedTermDays: json['recommendedTermDays'] as int,
        status: loanStatusFromWire(json['status'] as String),
        factors: (json['factorsJson'] as List<dynamic>? ?? const [])
            .cast<Map<String, dynamic>>()
            .map(CreditFactor.fromJson)
            .toList(),
        createdAt: DateTime.parse(json['createdAt'] as String),
      );

  final String id;
  final int requestedAmountMinor;
  final Currency currency;
  final int score;
  final String grade;
  final int maxLoanMinor;
  final int recommendedTermDays;
  final LoanStatus status;
  final List<CreditFactor> factors;
  final DateTime createdAt;
}
