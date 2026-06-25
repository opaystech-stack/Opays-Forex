import 'dart:convert';

import '../../../domain/money.dart';

/// Désérialise une liste de facteurs qui peut arriver soit comme liste JSON
/// (`/credit-scoring/score`), soit comme chaîne JSON encodée (`factorsJson` de
/// l'entité demande de crédit).
List<CreditFactor> factorsFromWire(dynamic raw) {
  if (raw == null) return const [];
  final list = raw is String
      ? (jsonDecode(raw) as List<dynamic>)
      : raw as List<dynamic>;
  return list
      .cast<Map<String, dynamic>>()
      .map(CreditFactor.fromJson)
      .toList();
}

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
      // Valeur inattendue : on retombe sur « risque élevé » plutôt que de
      // planter la désérialisation.
      return RiskBand.high;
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
        score: (json['score'] as num?)?.toInt() ?? 0,
        grade: json['grade'] as String? ?? '—',
        riskBand: riskBandFromWire(json['riskBand'] as String? ?? 'high'),
        maxLoanMinor: (json['maxLoanMinor'] as num?)?.toInt() ?? 0,
        recommendedTermDays:
            (json['recommendedTermDays'] as num?)?.toInt() ?? 0,
        currency: currencyFromCode(json['currency'] as String? ?? 'USD'),
        factors: factorsFromWire(json['factors']),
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

LoanStatus loanStatusFromWire(String? value) {
  switch ((value ?? '').toUpperCase()) {
    case 'SCORED':
      return LoanStatus.scored;
    case 'APPROVED':
      return LoanStatus.approved;
    case 'REJECTED':
      return LoanStatus.rejected;
    case 'DISBURSED':
      return LoanStatus.disbursed;
    default:
      // Valeur nulle/inattendue : repli sûr plutôt que de planter la
      // désérialisation (robustesse réseau, R offline-first).
      return LoanStatus.rejected;
  }
}

/// Parse une date ISO-8601 de façon résiliente : tolère une valeur nulle, vide
/// ou mal typée en retombant sur l'instant courant (UTC) plutôt que de lever.
DateTime _parseDateOrNow(dynamic raw) {
  if (raw is String && raw.trim().isNotEmpty) {
    return DateTime.tryParse(raw) ?? DateTime.now().toUtc();
  }
  return DateTime.now().toUtc();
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
        id: json['id'] as String? ?? '',
        requestedAmountMinor:
            (json['requestedAmountMinor'] as num?)?.toInt() ?? 0,
        currency: currencyFromCode(json['currency'] as String? ?? 'USD'),
        score: (json['score'] as num?)?.toInt() ?? 0,
        grade: json['grade'] as String? ?? '—',
        maxLoanMinor: (json['maxLoanMinor'] as num?)?.toInt() ?? 0,
        recommendedTermDays:
            (json['recommendedTermDays'] as num?)?.toInt() ?? 0,
        status: loanStatusFromWire(json['status'] as String?),
        factors: factorsFromWire(json['factorsJson'] ?? json['factors']),
        createdAt: _parseDateOrNow(json['createdAt']),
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
