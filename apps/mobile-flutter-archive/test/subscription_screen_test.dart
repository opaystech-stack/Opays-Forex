import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/theme/app_theme.dart';
import 'package:opaysbiz/features/subscription/data/subscription_repository.dart';
import 'package:opaysbiz/features/subscription/domain/subscription.dart';
import 'package:opaysbiz/features/subscription/presentation/subscription_screen.dart';

const _free = PlanDefinition(
  code: 'FREE',
  name: 'Gratuit',
  priceMonthlyMinor: 0,
  currency: 'USD',
  features: [],
  maxStores: 1,
  maxUsers: 2,
  maxApiKeys: 0,
);

const _pro = PlanDefinition(
  code: 'PRO',
  name: 'Pro',
  priceMonthlyMinor: 2900,
  currency: 'USD',
  features: ['multi_store', 'whatsapp', 'advanced_reports'],
  maxStores: 5,
  maxUsers: 15,
  maxApiKeys: 3,
);

const _enterprise = PlanDefinition(
  code: 'ENTERPRISE',
  name: 'Enterprise',
  priceMonthlyMinor: 9900,
  currency: 'USD',
  features: ['multi_store', 'ai_assistant', 'whatsapp', 'advanced_reports'],
  maxStores: -1,
  maxUsers: -1,
  maxApiKeys: -1,
);

const _plans = [_free, _pro, _enterprise];

PlanDefinition _byCode(String code) => _plans.firstWhere((p) => p.code == code);

SubscriptionOverview _overview(PlanDefinition plan) => SubscriptionOverview(
      planCode: plan.code,
      plan: plan,
      status: 'ACTIVE',
      storesUsed: 1,
      usersUsed: 1,
    );

/// Repository factice **stateful** : `change` bascule le plan courant, ce qui
/// permet de vérifier l'affichage du plan mis à jour après confirmation (R8.5).
class _FakeSubscriptionRepository implements SubscriptionRepository {
  _FakeSubscriptionRepository(this._currentCode);

  String _currentCode;
  String? lastChangeCode;

  @override
  Future<SubscriptionOverview> current() async => _overview(_byCode(_currentCode));

  @override
  Future<List<PlanDefinition>> plans() async => _plans;

  @override
  Future<SubscriptionOverview> change(String planCode) async {
    lastChangeCode = planCode;
    _currentCode = planCode;
    return _overview(_byCode(planCode));
  }
}

/// Avance le temps par petits pas pour résoudre les futures et les animations
/// finies, sans bloquer sur les timers persistants (SnackBar auto-fermeture).
Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 200));
  }
}

Future<_FakeSubscriptionRepository> _pumpScreen(
  WidgetTester tester, {
  String currentCode = 'FREE',
}) async {
  final repo = _FakeSubscriptionRepository(currentCode);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        subscriptionRepositoryProvider.overrideWithValue(repo),
      ],
      child: MaterialApp(
        theme: AppTheme.light,
        home: const SubscriptionScreen(),
      ),
    ),
  );
  await _settle(tester);
  return repo;
}

void main() {
  group('SubscriptionScreen — invite de mise à niveau (Requirement 8)', () {
    testWidgets(
        'R8.1/R8.3 — plan Free affiché, Fonction_Premium grisée avec cadenas',
        (tester) async {
      await _pumpScreen(tester);

      // Plan courant Free affiché (R8.1).
      expect(find.text('Plan Gratuit'), findsOneWidget);

      // « Multi-boutiques » verrouillée : cadenas + texte barré (R8.3).
      final featureFinder = find.widgetWithText(InkWell, 'Multi-boutiques');
      expect(featureFinder, findsOneWidget);
      expect(find.byIcon(Icons.lock_rounded), findsWidgets);

      final lockedLabel = tester.widget<Text>(
        find.descendant(
          of: featureFinder,
          matching: find.text('Multi-boutiques'),
        ),
      );
      expect(lockedLabel.style?.decoration, TextDecoration.lineThrough);
    });

    testWidgets('R8.3 — chaque ligne de fonction reste tactile (InkWell)',
        (tester) async {
      await _pumpScreen(tester);

      // Toutes les fonctions connues sont rendues et tactiles.
      expect(find.byType(InkWell), findsWidgets);
      // Plan Free n'inclut aucune fonction → aucune coche de succès.
      expect(find.byIcon(Icons.check_circle_rounded), findsNothing);
    });

    testWidgets(
        'R8.4 — toucher une Fonction_Premium verrouillée ouvre l’invite',
        (tester) async {
      await _pumpScreen(tester);

      await tester.tap(find.widgetWithText(InkWell, 'Multi-boutiques'));
      await _settle(tester);

      // L'invite présente les plans éligibles incluant la fonctionnalité.
      expect(find.text('Débloquer « Multi-boutiques »'), findsOneWidget);
      expect(find.text('Plan Pro'), findsOneWidget);
      expect(find.text('Plan Enterprise'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'Choisir'), findsWidgets);
    });

    testWidgets(
        'R8.5 — confirmer transmet le changement et affiche le plan mis à jour',
        (tester) async {
      final repo = await _pumpScreen(tester);

      await tester.tap(find.widgetWithText(InkWell, 'Multi-boutiques'));
      await _settle(tester);

      // Choisir le premier plan éligible (Pro, le moins cher).
      await tester.tap(find.widgetWithText(FilledButton, 'Choisir').first);
      await _settle(tester);

      // R8.5 : la demande de changement est transmise avec le bon code.
      expect(repo.lastChangeCode, 'PRO');

      // R8.5 : le plan mis à jour est affiché et confirmé à l'utilisateur.
      expect(find.text('Plan mis à jour : Pro.'), findsOneWidget);
      expect(find.text('Plan Pro'), findsOneWidget);
      // L'invite est refermée après confirmation.
      expect(find.text('Débloquer « Multi-boutiques »'), findsNothing);
    });

    testWidgets('R8.3 — une fonction incluse est marquée d’une coche (Pro)',
        (tester) async {
      await _pumpScreen(tester, currentCode: 'PRO');

      // Sur Pro, « Multi-boutiques » est incluse : coche, pas de cadenas dessus.
      expect(find.text('Plan Pro'), findsOneWidget);
      expect(find.byIcon(Icons.check_circle_rounded), findsWidgets);

      final featureFinder = find.widgetWithText(InkWell, 'Multi-boutiques');
      final label = tester.widget<Text>(
        find.descendant(
          of: featureFinder,
          matching: find.text('Multi-boutiques'),
        ),
      );
      expect(label.style?.decoration, isNot(TextDecoration.lineThrough));
    });
  });
}
