import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/features/credits/domain/credit_math.dart';

/// Test de propriété — Feature: mobile-merchant-suite, Property 16.
///
/// **Property 16 : Validation du montant de prêt strictement positif.**
/// Pour tout montant fourni à la création d'un Credit, le montant est accepté
/// si et seulement si il est strictement positif (> 0) ; sinon il est rejeté
/// via une [CreditMathException].
///
/// **Validates: Requirements 14.3**
///
/// Cible sous test : [CreditMath.validatePrincipal] (couche domain).
///
/// Implémentation PBT : `flutter_test` avec un générateur pseudo-aléatoire
/// déterministe (graine fixe) couvrant les plages négatives, nulle et
/// positives en unités mineures, plus les bornes critiques (`-1`, `0`, `1`).
/// Minimum 100 itérations. (Le projet n'utilise pas de bibliothèque PBT Dart
/// externe : `glados` est incompatible avec la version de `freezed` du projet.)

/// Indique si [CreditMath.validatePrincipal] accepte [amountMinor]
/// (c.-à-d. ne lève pas [CreditMathException]).
bool _accepts(int amountMinor) {
  try {
    CreditMath.validatePrincipal(amountMinor);
    return true;
  } on CreditMathException {
    return false;
  }
}

void main() {
  group('Feature: mobile-merchant-suite, Property 16', () {
    test(
      'un montant de prêt est accepté si et seulement si il est > 0 '
      '(Validates: Requirements 14.3)',
      () {
        // Graine fixe → reproductible. Génère des montants dans une large
        // plage signée, en garantissant la couverture des bornes critiques.
        final random = Random(20240614);
        const iterations = 200; // ≥ 100 itérations exigées.

        // Échantillons déterministes critiques autour du seuil 0.
        const edgeCases = <int>[-1000000, -1, 0, 1, 1000000];

        final samples = <int>[
          ...edgeCases,
          for (var i = 0; i < iterations - edgeCases.length; i++)
            // Plage [-1_000_000, 1_000_000], incluant négatifs, zéro, positifs.
            random.nextInt(2000001) - 1000000,
        ];

        for (final amountMinor in samples) {
          final expected = amountMinor > 0;
          expect(
            _accepts(amountMinor),
            expected,
            reason: 'montant=$amountMinor : acceptation attendue=$expected '
                '(accepté ⇔ montant > 0)',
          );
        }
      },
    );
  });
}
