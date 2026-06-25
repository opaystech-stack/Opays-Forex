import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/sync/conflict_resolver.dart';
import 'package:opaysbiz/core/sync/sync_models.dart';

/// Tests unitaires du `ConflictResolver` — règles métier de résolution de
/// conflits (steering offline-first, R17.5).
///
/// | Type de donnée        | Stratégie                   | Alerte |
/// |-----------------------|-----------------------------|--------|
/// | Ventes                | Conserver les deux          | non    |
/// | Stock (ajustement)    | Last-write-wins             | oui    |
/// | Fiches produit/client | Merge des champs            | non    |
/// | Crédits / paiements   | Conserver les deux          | oui    |
void main() {
  SyncChangeResult conflict(
    SyncEntity entity,
    String id, {
    bool needsReview = false,
    List<String> fields = const [],
  }) {
    return SyncChangeResult(
      id: id,
      entity: syncEntityWire(entity),
      status: 'conflict',
      conflictedFields: fields,
      needsReview: needsReview,
    );
  }

  group('strategyFor — règles métier par type de donnée', () {
    test('Ventes : conserver les deux, sans alerte', () {
      final spec = ConflictResolver.strategyFor(SyncEntity.sale);
      expect(spec.strategy, ConflictStrategy.keepBoth);
      expect(spec.alert, isFalse);
    });

    test('Ajustement de stock : last-write-wins + alerte', () {
      final spec = ConflictResolver.strategyFor(SyncEntity.stockMovement);
      expect(spec.strategy, ConflictStrategy.lastWriteWins);
      expect(spec.alert, isTrue);
    });

    test('Fiche produit : merge des champs, sans alerte', () {
      final spec = ConflictResolver.strategyFor(SyncEntity.product);
      expect(spec.strategy, ConflictStrategy.mergeFields);
      expect(spec.alert, isFalse);
    });

    test('Fiche client : merge des champs, sans alerte', () {
      final spec = ConflictResolver.strategyFor(SyncEntity.customer);
      expect(spec.strategy, ConflictStrategy.mergeFields);
      expect(spec.alert, isFalse);
    });

    test('Crédit : conserver les deux + alerte', () {
      final spec = ConflictResolver.strategyFor(SyncEntity.credit);
      expect(spec.strategy, ConflictStrategy.keepBoth);
      expect(spec.alert, isTrue);
    });

    test('Remboursement : conserver les deux + alerte', () {
      final spec = ConflictResolver.strategyFor(SyncEntity.creditPayment);
      expect(spec.strategy, ConflictStrategy.keepBoth);
      expect(spec.alert, isTrue);
    });
  });

  group('resolve — filtrage et besoin de revue', () {
    test('ne résout que les statuts conflict (ignore applied/skipped)', () {
      final resolutions = ConflictResolver.resolve([
        SyncChangeResult(
          id: 's1',
          entity: syncEntityWire(SyncEntity.sale),
          status: 'applied',
        ),
        SyncChangeResult(
          id: 'c1',
          entity: syncEntityWire(SyncEntity.customer),
          status: 'skipped',
        ),
        conflict(SyncEntity.stockMovement, 'sm1'),
      ]);

      expect(resolutions, hasLength(1));
      expect(resolutions.single.id, 'sm1');
      expect(resolutions.single.entity, SyncEntity.stockMovement);
    });

    test('un conflit de stock requiert une revue (alerte responsable)', () {
      final resolutions = ConflictResolver.resolve([
        conflict(SyncEntity.stockMovement, 'sm1'),
      ]);
      expect(resolutions.single.needsReview, isTrue);
      expect(resolutions.single.strategy, ConflictStrategy.lastWriteWins);
    });

    test('un conflit de crédit requiert une revue (alerte responsable)', () {
      final resolutions = ConflictResolver.resolve([
        conflict(SyncEntity.credit, 'cr1'),
      ]);
      expect(resolutions.single.needsReview, isTrue);
      expect(resolutions.single.strategy, ConflictStrategy.keepBoth);
    });

    test('un conflit de vente ne requiert pas de revue par défaut', () {
      final resolutions = ConflictResolver.resolve([
        conflict(SyncEntity.sale, 's1'),
      ]);
      expect(resolutions.single.needsReview, isFalse);
      expect(resolutions.single.strategy, ConflictStrategy.keepBoth);
    });

    test('needsReview serveur force la revue même sans alerte de stratégie', () {
      final resolutions = ConflictResolver.resolve([
        conflict(SyncEntity.product, 'p1', needsReview: true),
      ]);
      expect(resolutions.single.needsReview, isTrue);
      expect(resolutions.single.strategy, ConflictStrategy.mergeFields);
    });

    test('propage les champs en conflit signalés par le Backend', () {
      final resolutions = ConflictResolver.resolve([
        conflict(SyncEntity.product, 'p1', fields: ['name', 'price']),
      ]);
      expect(resolutions.single.conflictedFields, ['name', 'price']);
    });

    test('ignore les entités inconnues sans échouer', () {
      final resolutions = ConflictResolver.resolve([
        const SyncChangeResult(id: 'x1', entity: 'unknown', status: 'conflict'),
        conflict(SyncEntity.sale, 's1'),
      ]);
      expect(resolutions.map((r) => r.id), ['s1']);
    });
  });
}
