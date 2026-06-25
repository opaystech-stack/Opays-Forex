import 'package:glados/glados.dart';
import 'package:opaysbiz/features/insurance/domain/insurance_lock_guard.dart';
import 'package:opaysbiz/features/insurance/presentation/insurance_lock_view.dart';

/// Mappe un entier arbitraire vers une interaction du Module_Assurance.
///
/// En Dart, `%` avec un diviseur positif renvoie toujours un résultat dans
/// `[0, length)`, y compris pour les entiers négatifs — l'index est donc
/// toujours valide quelle que soit la valeur générée par glados.
InsuranceInteraction _toInteraction(int n) {
  const values = InsuranceInteraction.values;
  return values[n % values.length];
}

void main() {
  const guard = InsuranceLockGuard(
    regulatoryMention: InsuranceLockView.regulatoryMention,
  );

  // ---------------------------------------------------------------------------
  // Property 14: Aucune soumission de souscription Assurance.
  //
  // Pour TOUTE séquence d'interactions sur le Module_Assurance, l'App_Mobile
  // n'émet jamais de requête de souscription d'assurance (R9.5).
  // ---------------------------------------------------------------------------
  Glados(any.list(any.int), ExploreConfig(numRuns: 200)).test(
    'Feature: mobile-merchant-suite, Property 14 — '
    'Aucune soumission de souscription Assurance. '
    'Validates: Requirements 9.5',
    (rawSequence) {
      final interactions = rawSequence.map(_toInteraction).toList();
      // Invariant structurel : la souscription est désactivée en permanence.
      expect(InsuranceLockGuard.subscriptionEnabled, isFalse);
      expect(guard.isSubscribable, isFalse);

      // Aucune interaction, quelle que soit la séquence, ne produit de
      // soumission de souscription.
      expect(guard.submissionsEmitted(interactions), 0);
      for (final interaction in interactions) {
        expect(
          guard.handle(interaction),
          isNot(InsuranceLockEffect.subscriptionSubmitted),
        );
      }
    },
  );

  // ---------------------------------------------------------------------------
  // Tests d'exemple ciblant les comportements de garde (R9.3, R9.4, R9.5).
  // ---------------------------------------------------------------------------
  group('InsuranceLockGuard — exemples', () {
    test('R9.5 — la tentative de soumission est bloquée, jamais soumise', () {
      expect(
        guard.handle(InsuranceInteraction.attemptSubmission),
        InsuranceLockEffect.blocked,
      );
      expect(
        guard.submissionsEmitted(InsuranceInteraction.values),
        0,
      );
    });

    test('R9.3 — toucher/activer réaffiche la mention si affichable', () {
      expect(
        guard.handle(InsuranceInteraction.tapModule),
        InsuranceLockEffect.showMention,
      );
      expect(
        guard.handle(InsuranceInteraction.attemptActivation),
        InsuranceLockEffect.showMention,
      );
    });

    test('R9.4 — activation bloquée si la mention ne peut être affichée', () {
      const emptyMentionGuard = InsuranceLockGuard(regulatoryMention: '   ');
      expect(emptyMentionGuard.canActivate, isFalse);
      expect(
        emptyMentionGuard.handle(InsuranceInteraction.attemptActivation),
        InsuranceLockEffect.blocked,
      );
      // Même bloquée, aucune soumission n'est jamais émise.
      expect(
        emptyMentionGuard.submissionsEmitted(InsuranceInteraction.values),
        0,
      );
    });
  });
}
