import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/financing/domain/credit_score.dart';

void main() {
  group('CreditScore.fromJson (contrat backend camelCase)', () {
    test('parse la réponse réelle de /credit-scoring/score', () {
      final score = CreditScore.fromJson({
        'score': 742,
        'grade': 'B',
        'riskBand': 'low',
        'maxLoanMinor': 450000,
        'recommendedTermDays': 60,
        'currency': 'USD',
        'factors': [
          {'name': 'ventes_regulieres', 'impact': 0.30, 'value': 0.81},
          {'name': 'tendance_ventes', 'impact': 0.20, 'value': 0.65},
        ],
      });

      expect(score.score, 742);
      expect(score.grade, 'B');
      expect(score.riskBand, RiskBand.low);
      expect(score.maxLoanMinor, 450000);
      expect(score.recommendedTermDays, 60);
      expect(score.currency, Currency.usd);
      expect(score.factors, hasLength(2));
      expect(score.factors.first.name, 'ventes_regulieres');
    });

    test('ne plante pas si des champs numériques sont absents (null-safe)', () {
      final score = CreditScore.fromJson({'grade': 'C', 'currency': 'XOF'});
      expect(score.score, 0);
      expect(score.maxLoanMinor, 0);
      expect(score.recommendedTermDays, 0);
      expect(score.riskBand, RiskBand.high); // défaut sûr
      expect(score.factors, isEmpty);
    });

    test('riskBand inconnu → repli sur high sans exception', () {
      final score = CreditScore.fromJson({'score': 1, 'riskBand': 'wat'});
      expect(score.riskBand, RiskBand.high);
    });
  });

  group('LoanApplication.fromJson', () {
    test('décode factorsJson encodé en chaîne JSON', () {
      final app = LoanApplication.fromJson({
        'id': 'app-1',
        'requestedAmountMinor': 100000,
        'currency': 'USD',
        'score': 700,
        'grade': 'B',
        'maxLoanMinor': 450000,
        'recommendedTermDays': 60,
        'status': 'APPROVED',
        'factorsJson':
            '[{"name":"ventes_regulieres","impact":0.3,"value":0.8}]',
        'createdAt': '2026-06-19T10:00:00.000Z',
      });

      expect(app.status, LoanStatus.approved);
      expect(app.factors, hasLength(1));
      expect(app.factors.first.name, 'ventes_regulieres');
    });
  });
}
