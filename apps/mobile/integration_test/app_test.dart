import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:opaysbiz/core/sync/sync_models.dart';
import 'package:opaysbiz/features/auth/data/auth_repository.dart';
import 'package:opaysbiz/features/pos/application/pos_controller.dart';
import 'package:opaysbiz/features/pos/data/synchronizer.dart';
import 'package:opaysbiz/main.dart';

/// Faux dépôt d'authentification : accepte toute saisie et renvoie un jeton local.
/// Permet de jouer le scénario sans backend (offline-first).
class _FakeAuthRepository implements AuthRepository {
  @override
  Future<String> login({required String phone, required String password}) async {
    return 'fake-token';
  }
}

/// Faux synchroniseur : simule un serveur joignable (la file est vidée avec succès).
class _FakeSynchronizer implements Synchronizer {
  int flushCount = 0;

  @override
  Future<bool> flush(List<SyncChange> pending) async {
    flushCount++;
    return true;
  }
}

/// Synchroniseur hors-ligne : simule l'absence de réseau (les modifications restent en file).
class _OfflineSynchronizer implements Synchronizer {
  @override
  Future<bool> flush(List<SyncChange> pending) async => false;
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  Future<void> pumpApp(WidgetTester tester, Synchronizer synchronizer) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authRepositoryProvider.overrideWithValue(_FakeAuthRepository()),
          synchronizerProvider.overrideWithValue(synchronizer),
        ],
        child: const OpaysBizApp(),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> login(WidgetTester tester) async {
    await tester.enterText(find.byKey(const Key('login_phone')), '+243800000000');
    await tester.enterText(
      find.byKey(const Key('login_password')),
      'motdepasse123',
    );
    await tester.tap(find.byKey(const Key('login_submit')));
    await tester.pumpAndSettle();
  }

  testWidgets(
    'flux complet : connexion, panier, vente offline puis synchronisation',
    (tester) async {
      await pumpApp(tester, _FakeSynchronizer());

      // 1) Connexion → redirection vers la caisse.
      expect(find.byKey(const Key('login_submit')), findsOneWidget);
      await login(tester);
      expect(find.byKey(const Key('cart_total')), findsOneWidget);

      // 2) Ajout de produits au panier.
      await tester.tap(find.byKey(const Key('add_demo-1')));
      await tester.tap(find.byKey(const Key('add_demo-1')));
      await tester.tap(find.byKey(const Key('add_demo-2')));
      await tester.pump();
      // Total attendu : 2×2500 + 1×4500 = 9500 → "95.00 USD".
      expect(find.text('Total: 95.00 USD'), findsOneWidget);

      // 3) Création de la vente EN MODE HORS-LIGNE (persistée localement + mise en file).
      await tester.tap(find.byKey(const Key('validate_sale')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('sale_confirmation')), findsOneWidget);
      expect(find.text('En attente: 1'), findsOneWidget);

      // 4) Déclenchement de la synchronisation (serveur joignable) → file vidée.
      await tester.tap(find.byKey(const Key('sync_button')));
      await tester.pumpAndSettle();
      expect(find.text('En attente: 0'), findsOneWidget);
      expect(find.byKey(const Key('sync_status')), findsOneWidget);
      expect(find.text('Synchronise'), findsOneWidget);
    },
  );

  testWidgets(
    'hors-ligne : la vente reste en file tant que le reseau est indisponible',
    (tester) async {
      await pumpApp(tester, _OfflineSynchronizer());
      await login(tester);

      await tester.tap(find.byKey(const Key('add_demo-3')));
      await tester.pump();
      await tester.tap(find.byKey(const Key('validate_sale')));
      await tester.pumpAndSettle();
      expect(find.text('En attente: 1'), findsOneWidget);

      // Sync hors-ligne : la modification reste en attente.
      await tester.tap(find.byKey(const Key('sync_button')));
      await tester.pumpAndSettle();
      expect(find.text('En attente: 1'), findsOneWidget);
      expect(
        find.textContaining('Hors ligne'),
        findsOneWidget,
      );
    },
  );
}
