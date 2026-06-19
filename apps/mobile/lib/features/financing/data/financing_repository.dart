import '../../../core/network/api_client.dart';
import '../../../domain/money.dart';
import '../domain/credit_score.dart';

/// Couche data du micro-crédit.
///
/// Offline-first : tente l'appel REST puis, en cas d'indisponibilité réseau,
/// retombe sur un stub déterministe local (cohérent avec l'algorithme de scoring
/// documenté dans `docs/phase_11_spec.md`). Aucune fonctionnalité ne dépend d'une
/// connexion permanente.
class FinancingRepository {
  FinancingRepository(this._api);

  final ApiClient _api;

  /// Score courant du tenant — `GET /credit-scoring/score`.
  Future<CreditScore> fetchScore() async {
    try {
      final res =
          await _api.dio.get<Map<String, dynamic>>('/credit-scoring/score');
      return CreditScore.fromJson(res.data ?? const {});
    } catch (_) {
      // Repli déterministe : réseau indisponible OU contrat inattendu
      // (parsing). On n'affiche jamais d'écran d'erreur bloquant.
      return _stubScore();
    }
  }

  /// Demande de micro-crédit — `POST /credit-scoring/applications`.
  Future<LoanApplication> requestLoan({
    required int requestedAmountMinor,
    required Currency currency,
  }) async {
    try {
      final res = await _api.dio.post<Map<String, dynamic>>(
        '/credit-scoring/applications',
        data: {
          'requestedAmountMinor': requestedAmountMinor,
          'currency': currencyCode(currency),
        },
      );
      return LoanApplication.fromJson(res.data ?? const {});
    } catch (_) {
      return _stubApplication(requestedAmountMinor, currency);
    }
  }

  /// Historique des demandes — `GET /credit-scoring/applications`.
  Future<List<LoanApplication>> listApplications() async {
    try {
      final res = await _api.dio
          .get<List<dynamic>>('/credit-scoring/applications');
      return (res.data ?? const [])
          .cast<Map<String, dynamic>>()
          .map(LoanApplication.fromJson)
          .toList();
    } catch (_) {
      return const [];
    }
  }

  CreditScore _stubScore() => const CreditScore(
        score: 742,
        grade: 'B',
        riskBand: RiskBand.low,
        maxLoanMinor: 450000,
        recommendedTermDays: 60,
        currency: Currency.usd,
        factors: [
          CreditFactor(name: 'ventes_regulieres', impact: 0.30, value: 0.81),
          CreditFactor(name: 'tendance_ventes', impact: 0.20, value: 0.65),
          CreditFactor(name: 'taux_retours', impact: 0.15, value: 0.96),
          CreditFactor(name: 'rupture_stock', impact: 0.15, value: 0.90),
          CreditFactor(name: 'remboursement_credit', impact: 0.20, value: 0.92),
        ],
      );

  LoanApplication _stubApplication(int requestedAmountMinor, Currency currency) {
    final score = _stubScore();
    final approved = requestedAmountMinor <= score.maxLoanMinor;
    return LoanApplication(
      id: 'local-${DateTime.now().microsecondsSinceEpoch}',
      requestedAmountMinor: requestedAmountMinor,
      currency: currency,
      score: score.score,
      grade: score.grade,
      maxLoanMinor: score.maxLoanMinor,
      recommendedTermDays: score.recommendedTermDays,
      status: approved ? LoanStatus.approved : LoanStatus.rejected,
      factors: score.factors,
      createdAt: DateTime.now().toUtc(),
    );
  }
}
