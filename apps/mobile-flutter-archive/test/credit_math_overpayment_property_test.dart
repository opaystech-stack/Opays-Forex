import 'package:glados/glados.dart';
import 'package:opaysbiz/features/credits/domain/credit_math.dart';

/// Test de propriété — Feature: mobile-merchant-suite, Property 18.
///
/// **Property 18 : Rejet d'un remboursement supérieur au solde.**
/// Pour tout Credit et tout remboursement dont le montant dépasse le solde
/// restant, l'App_Mobile refuse l'enregistrement, laisse le solde inchangé et
/// affiche un message français exigeant un montant inférieur ou égal au solde.
/// À l'inverse, tout remboursement strictement positif et ≤ solde est accepté
/// et produit le nouveau solde attendu (solde − montant).
///
/// **Validates: Requirements 15.5**
///
/// Cible sous test : [CreditMath.validateRepayment] / [CreditMath.applyRepayment]
/// (couche domain). Bibliothèque PBT : `glados` (≥ 100 itérations).

/// Indique si [CreditMath.validateRepayment] accepte le couple
/// (solde restant, montant) sans lever [CreditMathException].
bool _accepts({required int remainingMinor, required int amountMinor}) {
  try {
    CreditMath.validateRepayment(
      remainingMinor: remainingMinor,
      amountMinor: amountMinor,
    );
    return true;
  } on CreditMathException {
    return false;
  }
}

void main() {
  // Feature: mobile-merchant-suite, Property 18
  //
  // Générateurs intelligents : à partir de trois entiers arbitraires, on dérive
  // un scénario valide où principalMinor > 0, 0 ≤ paidMinor ≤ principalMinor, et
  // amountMinor > 0 couvre aussi bien les montants ≤ solde restant que > solde
  // restant (afin d'exercer les deux branches de la règle R15.5).
  //
  // Validates: Requirements 15.5
  Glados3<int, int, int>(
    any.int,
    any.int,
    any.int,
    // ignore: avoid_redundant_argument_values
    ExploreConfig(numRuns: 100), // ≥ 100 itérations exigées par le plan.
  ).test('Feature: mobile-merchant-suite, Property 18', (a, b, c) {
    final principalMinor = 1 + (a.abs() % 1000000); // 1 .. 1_000_000
    final paidMinor = b.abs() % (principalMinor + 1); // 0 .. principalMinor
    final remaining = CreditMath.remainingBalanceMinor(
      principalMinor: principalMinor,
      paidMinor: paidMinor,
    );
    // amountMinor ∈ [1, 2*remaining + 1] : couvre ≤ solde et > solde.
    final amountMinor = 1 + (c.abs() % (2 * remaining + 2));

    final exceedsBalance = amountMinor > remaining;

    if (exceedsBalance) {
      // Refus : validateRepayment et applyRepayment lèvent CreditMathException.
      expect(
        _accepts(remainingMinor: remaining, amountMinor: amountMinor),
        isFalse,
        reason: 'remaining=$remaining amount=$amountMinor doit être rejeté',
      );

      CreditMathException? thrown;
      try {
        CreditMath.applyRepayment(
          principalMinor: principalMinor,
          paidMinor: paidMinor,
          amountMinor: amountMinor,
        );
      } on CreditMathException catch (e) {
        thrown = e;
      }
      expect(
        thrown,
        isNotNull,
        reason: 'applyRepayment doit refuser un sur-paiement',
      );

      // Message français exigeant un montant ≤ solde.
      expect(thrown!.message, contains('inférieur ou égal au solde'));

      // Le solde reste inchangé : un recalcul redonne la même valeur.
      expect(
        CreditMath.remainingBalanceMinor(
          principalMinor: principalMinor,
          paidMinor: paidMinor,
        ),
        remaining,
      );
    } else {
      // Acceptation : remboursement strictement positif et ≤ solde restant.
      expect(
        _accepts(remainingMinor: remaining, amountMinor: amountMinor),
        isTrue,
        reason: 'remaining=$remaining amount=$amountMinor doit être accepté',
      );

      final newBalance = CreditMath.applyRepayment(
        principalMinor: principalMinor,
        paidMinor: paidMinor,
        amountMinor: amountMinor,
      );
      expect(newBalance, remaining - amountMinor);
      expect(newBalance, greaterThanOrEqualTo(0));
    }
  });
}
