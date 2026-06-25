import 'package:glados/glados.dart';
import 'package:opaysbiz/features/credits/domain/credit_math.dart';

/// Test de propriété — Feature: mobile-merchant-suite, Property 17.
///
/// **Property 17 : Solde de crédit cohérent.**
/// Pour tout Credit (montant prêté strictement positif) et toute suite de
/// remboursements valides, le solde restant est égal au montant prêté moins la
/// somme des remboursements, et reste compris entre 0 et le montant prêté.
///
/// **Validates: Requirements 15.1, 15.4**
///
/// Cible sous test : [CreditMath] (couche domain) — `remainingBalanceMinor` /
/// `applyRepayment`. Solde restant = principal − somme(remboursements).
///
/// Implémentation PBT : `glados` (≥ 100 itérations via `ExploreConfig`). Les
/// générateurs produisent un principal positif et une suite arbitraire de
/// montants ; seuls les remboursements valides (0 < montant ≤ solde restant)
/// sont appliqués, la suite restante modélisant ainsi une « suite de
/// remboursements valides » au sens de la Property 17.
void main() {
  group('Feature: mobile-merchant-suite, Property 17', () {
    Glados2<int, List<int>>(
      // Montant prêté strictement positif (> 0). Le total remboursé étant
      // toujours borné par le principal (voir corps du test), aucune somme ne
      // peut dépasser ce montant : pas de risque de dépassement d'entier.
      any.positiveInt,
      // Suite arbitraire de montants candidats au remboursement (> 0).
      // Seuls les remboursements ≤ solde restant sont appliqués (voir corps du
      // test), donc le total remboursé reste borné par le principal : pas de
      // dépassement d'entier même avec des montants candidats arbitrairement
      // grands.
      any.list(any.positiveInt),
      ExploreConfig(numRuns: 200),
    ).test(
      'le solde restant = principal − somme(remboursements valides) et reste '
      'borné entre 0 et le principal (Validates: Requirements 15.1, 15.4)',
      (principalMinor, candidatePayments) {
        var paidMinor = 0;

        for (final candidate in candidatePayments) {
          final remainingBefore = CreditMath.remainingBalanceMinor(
            principalMinor: principalMinor,
            paidMinor: paidMinor,
          );

          // On n'applique que les remboursements VALIDES (Property 17 porte sur
          // une suite de remboursements valides). Un montant excédant le solde
          // restant relève de la Property 18 et est ici ignoré.
          if (candidate > remainingBefore) {
            continue;
          }

          final remainingAfter = CreditMath.applyRepayment(
            principalMinor: principalMinor,
            paidMinor: paidMinor,
            amountMinor: candidate,
          );
          paidMinor += candidate;

          // Cohérence : nouveau solde = principal − total remboursé.
          expect(remainingAfter, principalMinor - paidMinor);
          // Le solde reste borné entre 0 et le montant prêté.
          expect(remainingAfter >= 0, isTrue);
          expect(remainingAfter <= principalMinor, isTrue);
        }

        // Invariant final : solde = principal − somme des remboursements.
        final finalRemaining = CreditMath.remainingBalanceMinor(
          principalMinor: principalMinor,
          paidMinor: paidMinor,
        );
        expect(finalRemaining, principalMinor - paidMinor);
        expect(finalRemaining >= 0, isTrue);
        expect(finalRemaining <= principalMinor, isTrue);
      },
    );
  });
}
