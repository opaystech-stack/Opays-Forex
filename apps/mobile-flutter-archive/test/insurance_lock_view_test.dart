import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/theme/app_theme.dart';
import 'package:opaysbiz/features/insurance/presentation/insurance_lock_view.dart';

Future<void> _pumpLockView(WidgetTester tester) async {
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      home: const InsuranceLockView(),
    ),
  );
}

void main() {
  group('InsuranceLockView — verrou réglementaire (Requirement 9)', () {
    testWidgets('R9.1 — module grisé avec cadenas et badges d’état',
        (tester) async {
      await _pumpLockView(tester);

      expect(find.byKey(const Key('insurance_lock_card')), findsOneWidget);
      expect(find.byKey(const Key('insurance_lock_icon')), findsOneWidget);
      expect(
        find.text(InsuranceLockView.comingSoonBadge),
        findsOneWidget,
      );
      expect(
        find.text(InsuranceLockView.lockedBadge),
        findsOneWidget,
      );
    });

    testWidgets('R9.2 — mention réglementaire française affichée à proximité',
        (tester) async {
      await _pumpLockView(tester);

      expect(
        find.byKey(const Key('insurance_regulatory_mention')),
        findsOneWidget,
      );
      expect(find.text(InsuranceLockView.regulatoryMention), findsWidgets);
      // La mention indique l'indisponibilité de la souscription mobile.
      expect(
        InsuranceLockView.regulatoryMention.toLowerCase(),
        contains('souscription'),
      );
    });

    testWidgets(
        'R9.3 — toute activation réaffiche la mention sans rendre souscriptible',
        (tester) async {
      await _pumpLockView(tester);

      await tester.tap(find.byKey(const Key('insurance_lock_card')));
      await tester.pumpAndSettle();

      // La mention est réaffichée dans la boîte de dialogue d'activation.
      expect(
        find.byKey(const Key('insurance_regulatory_mention_dialog')),
        findsOneWidget,
      );
      // Aucun bouton de souscription n'est proposé : seule la fermeture existe.
      expect(find.widgetWithText(FilledButton, 'Souscrire'), findsNothing);
      expect(find.widgetWithText(FilledButton, 'Confirmer'), findsNothing);
      expect(find.byKey(const Key('insurance_mention_close')), findsOneWidget);
    });

    testWidgets('R9.3 — fermeture puis nouvelle activation réaffiche la mention',
        (tester) async {
      await _pumpLockView(tester);

      Future<void> activateAndClose() async {
        await tester.tap(find.byKey(const Key('insurance_lock_card')));
        await tester.pumpAndSettle();
        expect(
          find.byKey(const Key('insurance_regulatory_mention_dialog')),
          findsOneWidget,
        );
        await tester.tap(find.byKey(const Key('insurance_mention_close')));
        await tester.pumpAndSettle();
      }

      await activateAndClose();
      await activateAndClose();
    });

    testWidgets('R9.4 — la mention est affichable (pré-condition d’activation)',
        (tester) async {
      // canActivate gouverne l'activation : il n'est vrai que si la mention
      // peut être affichée. La mention étant non vide, il vaut true.
      expect(InsuranceLockView.regulatoryMention.trim(), isNotEmpty);
      expect(InsuranceLockView.canActivate, isTrue);
    });

    testWidgets('R9.5 — aucune soumission de souscription possible',
        (tester) async {
      await _pumpLockView(tester);

      // Souscription désactivée de manière permanente.
      expect(InsuranceLockView.subscriptionEnabled, isFalse);

      // Aucun bouton de souscription n'est présent sur la vue verrouillée.
      expect(find.text('Souscrire'), findsNothing);
      expect(find.byType(TextFormField), findsNothing);
    });
  });
}
