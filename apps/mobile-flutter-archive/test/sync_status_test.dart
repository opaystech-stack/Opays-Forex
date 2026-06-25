import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/sync/sync_status.dart';
import 'package:opaysbiz/core/sync/sync_status_controller.dart';
import 'package:opaysbiz/core/widgets/sync_status_badge.dart';

void main() {
  group('SyncStatusState — dérivation du statut (R17.3)', () {
    test('en ligne, rien en attente => À jour', () {
      const s = SyncStatusState.initial;
      expect(s.kind, SyncStatusKind.upToDate);
      expect(s.label, 'À jour');
    });

    test('éléments en attente => N en attente (orange)', () {
      const s = SyncStatusState(pendingCount: 3);
      expect(s.kind, SyncStatusKind.pending);
      expect(s.label, '3 en attente');
    });

    test('un seul élément en attente => libellé au singulier numérique', () {
      const s = SyncStatusState(pendingCount: 1);
      expect(s.label, '1 en attente');
    });

    test('synchronisation en cours prime sur les éléments en attente', () {
      const s = SyncStatusState(syncing: true, pendingCount: 5);
      expect(s.kind, SyncStatusKind.syncing);
      expect(s.label, 'Synchronisation…');
    });

    test('hors ligne sans rien en attente => Hors ligne', () {
      const s = SyncStatusState(online: false);
      expect(s.kind, SyncStatusKind.offline);
      expect(s.label, 'Hors ligne');
    });

    test('hors ligne mais des éléments en file => priorité au compteur', () {
      const s = SyncStatusState(online: false, pendingCount: 2);
      expect(s.kind, SyncStatusKind.pending);
      expect(s.label, '2 en attente');
    });
  });

  group('SyncStatusController — transitions non bloquantes', () {
    test('setPendingCount met à jour le compteur et borne les négatifs', () {
      final c = SyncStatusController()..setPendingCount(4);
      expect(c.state.pendingCount, 4);
      expect(c.state.kind, SyncStatusKind.pending);

      c.setPendingCount(-1);
      expect(c.state.pendingCount, 0);
      expect(c.state.kind, SyncStatusKind.upToDate);
    });

    test('beginSync puis endSync reflète le travail restant', () {
      final c = SyncStatusController(const SyncStatusState(pendingCount: 3))
        ..beginSync();
      expect(c.state.syncing, isTrue);
      expect(c.state.kind, SyncStatusKind.syncing);

      c.endSync(remainingPending: 0);
      expect(c.state.syncing, isFalse);
      expect(c.state.kind, SyncStatusKind.upToDate);
    });

    test('endSync conserve les éléments non confirmés (échec silencieux)', () {
      final c = SyncStatusController(const SyncStatusState(pendingCount: 5))
        ..beginSync()
        ..endSync(remainingPending: 2);
      expect(c.state.syncing, isFalse);
      expect(c.state.pendingCount, 2);
      expect(c.state.kind, SyncStatusKind.pending);
    });

    test('setOnline bascule la connectivité sans purger la file', () {
      final c = SyncStatusController(const SyncStatusState(pendingCount: 1))
        ..setOnline(online: false);
      expect(c.state.online, isFalse);
      expect(c.state.pendingCount, 1);

      final empty = SyncStatusController()..setOnline(online: false);
      expect(empty.state.kind, SyncStatusKind.offline);
    });

    test('reset revient à l état initial', () {
      final c = SyncStatusController(
        const SyncStatusState(online: false, syncing: true, pendingCount: 7),
      )..reset();
      expect(c.state, SyncStatusState.initial);
    });
  });

  group('SyncStatusController — indicateur de revue non bloquant (R17.5)', () {
    test('endSync remonte le nombre de conflits à vérifier', () {
      final c = SyncStatusController(const SyncStatusState(pendingCount: 4))
        ..beginSync()
        ..endSync(remainingPending: 1, needsReviewCount: 2);
      expect(c.state.pendingCount, 1);
      expect(c.state.needsReviewCount, 2);
      expect(c.state.hasReviews, isTrue);
      expect(c.state.reviewLabel, '2 à vérifier');
    });

    test('endSync sans needsReviewCount conserve la valeur courante', () {
      final c = SyncStatusController(
        const SyncStatusState(pendingCount: 2, needsReviewCount: 3),
      )..endSync(remainingPending: 0);
      expect(c.state.needsReviewCount, 3);
    });

    test('setNeedsReview borne les négatifs et reste non bloquant', () {
      final c = SyncStatusController()..setNeedsReview(5);
      expect(c.state.needsReviewCount, 5);
      // L'indicateur de revue ne change pas la catégorie (non bloquant).
      expect(c.state.kind, SyncStatusKind.upToDate);

      c.setNeedsReview(-1);
      expect(c.state.needsReviewCount, 0);
      expect(c.state.hasReviews, isFalse);
    });
  });

  group('SyncStatusBadge — rendu charte (point coloré + libellé)', () {
    testWidgets('affiche le libellé À jour quand tout est synchronisé',
        (tester) async {
      await tester.pumpWidget(
        const ProviderScope(
          child: MaterialApp(home: Scaffold(body: SyncStatusBadge())),
        ),
      );
      expect(find.text('À jour'), findsOneWidget);
    });

    testWidgets('affiche le compteur « N en attente » via le provider',
        (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            syncStatusControllerProvider.overrideWith(
              (ref) => SyncStatusController(
                const SyncStatusState(pendingCount: 3),
              ),
            ),
          ],
          child: const MaterialApp(home: Scaffold(body: SyncStatusBadge())),
        ),
      );
      expect(find.text('3 en attente'), findsOneWidget);
    });

    testWidgets('réagit aux mises à jour du contrôleur sans bloquer l UI',
        (tester) async {
      final container = ProviderContainer();
      addTearDown(container.dispose);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: const MaterialApp(home: Scaffold(body: SyncStatusBadge())),
        ),
      );
      expect(find.text('À jour'), findsOneWidget);

      container.read(syncStatusControllerProvider.notifier).setPendingCount(2);
      await tester.pump();
      expect(find.text('2 en attente'), findsOneWidget);
    });
  });
}
