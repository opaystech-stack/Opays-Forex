import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/features/intelligence/application/feature_gating_controller.dart';
import 'package:opaysbiz/features/intelligence/application/rag_usage_controller.dart';
import 'package:opaysbiz/features/intelligence/domain/rag_usage.dart';
import 'package:opaysbiz/features/intelligence/domain/subscription_view.dart';
import 'package:opaysbiz/features/intelligence/presentation/feature_gate.dart';
import 'package:opaysbiz/features/intelligence/presentation/rag_usage_display.dart';

/// Faux contrôleur de gating : renvoie une [SubscriptionView] fixe, sans I/O.
class _FakeGatingController extends FeatureGatingController {
  _FakeGatingController(this._view);

  final SubscriptionView _view;

  @override
  Future<SubscriptionView> build() async => _view;
}

Widget _host(Widget child, {required List<Override> overrides}) {
  return ProviderScope(
    overrides: overrides,
    child: MaterialApp(
      home: Scaffold(body: child),
    ),
  );
}

void main() {
  group('UpgradePrompt (R8.7)', () {
    testWidgets('affiche badge verrouillé, libellé FR et bouton de mise à niveau',
        (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: UpgradePrompt(featureKey: kFeatureRagVectoriel),
          ),
        ),
      );

      expect(find.text(kLockedFeatureTitle), findsOneWidget);
      expect(find.text(kLockedBadgeLabel), findsOneWidget);
      expect(find.text('RAG vectoriel'), findsOneWidget);
      expect(find.text(kUpgradeButtonLabel), findsOneWidget);
      expect(find.byIcon(Icons.lock_outline), findsOneWidget);
    });

    testWidgets('le bouton déclenche le callback de mise à niveau',
        (tester) async {
      var tapped = false;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: UpgradePrompt(
              featureKey: kFeatureRagVectoriel,
              onUpgrade: () => tapped = true,
            ),
          ),
        ),
      );

      await tester.tap(find.text(kUpgradeButtonLabel));
      expect(tapped, isTrue);
    });
  });

  group('FeatureGate (R8.7, R9.3)', () {
    testWidgets("fonction verrouillée ⇒ affiche l'invite de mise à niveau",
        (tester) async {
      const view = SubscriptionView(
        plan: 'GRATUIT',
        lockedFeatures: <String>{kFeatureRagVectoriel},
      );
      await tester.pumpWidget(
        _host(
          const FeatureGate(
            featureKey: kFeatureRagVectoriel,
            child: Text('contenu déverrouillé'),
          ),
          overrides: [
            featureGatingControllerProvider
                .overrideWith(() => _FakeGatingController(view)),
          ],
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(UpgradePrompt), findsOneWidget);
      expect(find.text(kLockedFeatureTitle), findsOneWidget);
      expect(find.text('contenu déverrouillé'), findsNothing);
    });

    testWidgets('fonction déverrouillée ⇒ affiche le contenu',
        (tester) async {
      const view = SubscriptionView(
        plan: 'PRO',
      );
      await tester.pumpWidget(
        _host(
          const FeatureGate(
            featureKey: kFeatureRagVectoriel,
            child: Text('contenu déverrouillé'),
          ),
          overrides: [
            featureGatingControllerProvider
                .overrideWith(() => _FakeGatingController(view)),
          ],
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('contenu déverrouillé'), findsOneWidget);
      expect(find.byType(UpgradePrompt), findsNothing);
    });
  });

  group('RagUsageDisplay (R2.5)', () {
    testWidgets('quota fini ⇒ affiche utilisé / quota + jauge', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: RagUsageDisplay(
              usage: RagUsage(usedBytes: 1048576, quotaBytes: 52428800),
            ),
          ),
        ),
      );

      // 1 Mo utilisé / 50 Mo de quota.
      expect(find.text('1 Mo / 50 Mo'), findsOneWidget);
      expect(find.byType(LinearProgressIndicator), findsOneWidget);
    });

    testWidgets('quota illimité (Enterprise) ⇒ affiche « Illimité », sans jauge',
        (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: RagUsageDisplay(
              usage: RagUsage(usedBytes: 9437184),
            ),
          ),
        ),
      );

      // 9 Mo utilisés / Illimité.
      expect(find.text('9 Mo / $kRagUnlimitedLabel'), findsOneWidget);
      expect(find.text(kRagUnlimitedLabel), findsWidgets);
      expect(find.byType(LinearProgressIndicator), findsNothing);
    });
  });

  group('RagUsageView (R2.5)', () {
    testWidgets('état data ⇒ rend RagUsageDisplay', (tester) async {
      await tester.pumpWidget(
        _host(
          const RagUsageView(),
          overrides: [
            ragUsageProvider.overrideWith(
              (ref) async =>
                  const RagUsage(usedBytes: 1048576, quotaBytes: 52428800),
            ),
          ],
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(RagUsageDisplay), findsOneWidget);
      expect(find.text('1 Mo / 50 Mo'), findsOneWidget);
    });
  });

  group('formatBytesFr', () {
    test('formate les multiples binaires en libellés FR', () {
      expect(formatBytesFr(0), '0 o');
      expect(formatBytesFr(512), '512 o');
      expect(formatBytesFr(1024), '1 Ko');
      expect(formatBytesFr(1536), '1,5 Ko');
      expect(formatBytesFr(1048576), '1 Mo');
      expect(formatBytesFr(52428800), '50 Mo');
    });
  });
}
