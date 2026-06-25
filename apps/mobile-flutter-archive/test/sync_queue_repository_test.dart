import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/core/sync/sync_models.dart';
import 'package:opaysbiz/core/sync/sync_queue_repository.dart';

/// Tests unitaires du `SyncQueueRepository` (R17.2 lecture FIFO,
/// R17.5 conservation/retry des modifications non confirmées).
///
/// Utilise une base Drift en mémoire comme Stockage_Local et le `LocalWrite`
/// existant pour enfiler les modifications (réutilisation de l'infrastructure).
void main() {
  late AppDatabase db;
  late LocalWrite localWrite;
  late SyncQueueRepository repo;

  setUp(() {
    db = AppDatabase(NativeDatabase.memory());
    localWrite = LocalWrite(db);
    repo = SyncQueueRepository(db);
  });

  tearDown(() async {
    await db.close();
  });

  /// Enfile une entrée `PendingSync` minimale via le helper offline-first, sans
  /// dépendre d'une table métier concrète (le payload suffit au test de la file).
  Future<void> enqueue(
    SyncEntity entity,
    String id, {
    Map<String, dynamic> data = const {},
    DateTime? updatedAt,
  }) {
    return localWrite.commit(
      write: () async {},
      changes: [
        SyncChange(
          entity: entity,
          id: id,
          updatedAt: updatedAt ?? DateTime.utc(2024),
          data: data,
        ),
      ],
    );
  }

  SyncChangeResult result(
    SyncEntity entity,
    String id,
    String status, {
    bool needsReview = false,
  }) {
    return SyncChangeResult(
      id: id,
      entity: syncEntityWire(entity),
      status: status,
      needsReview: needsReview,
    );
  }

  group('Lecture FIFO (R17.2)', () {
    test('relit les modifications dans leur ordre d insertion', () async {
      await enqueue(SyncEntity.sale, 's1');
      await enqueue(SyncEntity.customer, 'c1');
      await enqueue(SyncEntity.credit, 'cr1');

      final entries = await repo.pending();

      expect(entries.map((e) => e.change.id), ['s1', 'c1', 'cr1']);
      // seq strictement croissant (ordre FIFO).
      expect(entries[0].seq < entries[1].seq, isTrue);
      expect(entries[1].seq < entries[2].seq, isTrue);
    });

    test('reconstruit fidèlement entity, id, updatedAt et payload', () async {
      await enqueue(
        SyncEntity.creditPayment,
        'p1',
        data: {'amountMinor': 500, 'note': 'acompte'},
        updatedAt: DateTime.utc(2024, 5, 6, 7, 8, 9),
      );

      final entries = await repo.pendingChanges();
      expect(entries, hasLength(1));
      final change = entries.single;
      expect(change.entity, SyncEntity.creditPayment);
      expect(change.id, 'p1');
      expect(
        change.updatedAt.isAtSameMomentAs(DateTime.utc(2024, 5, 6, 7, 8, 9)),
        isTrue,
      );
      expect(change.data['amountMinor'], 500);
      expect(change.data['note'], 'acompte');
    });

    test('limit borne le batch aux plus anciennes entrées', () async {
      await enqueue(SyncEntity.sale, 's1');
      await enqueue(SyncEntity.sale, 's2');
      await enqueue(SyncEntity.sale, 's3');

      final batch = await repo.pending(limit: 2);
      expect(batch.map((e) => e.change.id), ['s1', 's2']);
    });

    test('count reflète le nombre d entrées en attente', () async {
      expect(await repo.count(), 0);
      await enqueue(SyncEntity.sale, 's1');
      await enqueue(SyncEntity.customer, 'c1');
      expect(await repo.count(), 2);
    });
  });

  group('Purge des éléments confirmés (R17.5)', () {
    test('purge les entrées applied et skipped', () async {
      await enqueue(SyncEntity.sale, 's1');
      await enqueue(SyncEntity.customer, 'c1');
      await enqueue(SyncEntity.credit, 'cr1');
      final pushed = await repo.pending();

      final purged = await repo.purgeConfirmed(
        pushed: pushed,
        results: [
          result(SyncEntity.sale, 's1', 'applied'),
          result(SyncEntity.customer, 'c1', 'skipped'),
          result(SyncEntity.credit, 'cr1', 'applied'),
        ],
      );

      expect(purged, 3);
      expect(await repo.count(), 0);
    });

    test('purge sélective : ne retire que les couples (entity, id) confirmés',
        () async {
      await enqueue(SyncEntity.sale, 's1');
      await enqueue(SyncEntity.sale, 's2');
      final pushed = await repo.pending();

      await repo.purgeConfirmed(
        pushed: pushed,
        results: [result(SyncEntity.sale, 's1', 'applied')],
      );

      final remaining = await repo.pendingChanges();
      expect(remaining.map((e) => e.id), ['s2']);
    });
  });

  group('Conservation / retry des échecs (R17.5, Property 23)', () {
    test('un conflit reste en file pour retry', () async {
      await enqueue(SyncEntity.credit, 'cr1');
      final pushed = await repo.pending();

      final purged = await repo.purgeConfirmed(
        pushed: pushed,
        results: [
          result(SyncEntity.credit, 'cr1', 'conflict', needsReview: true),
        ],
      );

      expect(purged, 0);
      expect((await repo.pendingChanges()).single.id, 'cr1');
    });

    test('une entrée absente des résultats (échec) reste en file', () async {
      await enqueue(SyncEntity.sale, 's1');
      await enqueue(SyncEntity.sale, 's2');
      final pushed = await repo.pending();

      // Le Backend n'a confirmé que s1 ; s2 a échoué (aucun résultat).
      await repo.purgeConfirmed(
        pushed: pushed,
        results: [result(SyncEntity.sale, 's1', 'applied')],
      );

      expect((await repo.pendingChanges()).map((e) => e.id), ['s2']);
    });

    test('la même entrée non confirmée est relue au cycle suivant', () async {
      await enqueue(SyncEntity.sale, 's1');

      // Cycle 1 : échec (aucun résultat) → reste en file.
      var pushed = await repo.pending();
      await repo.purgeConfirmed(pushed: pushed, results: const []);
      expect((await repo.pendingChanges()).single.id, 's1');

      // Cycle 2 : succès → purgée.
      pushed = await repo.pending();
      await repo.purgeConfirmed(
        pushed: pushed,
        results: [result(SyncEntity.sale, 's1', 'applied')],
      );
      expect(await repo.count(), 0);
    });

    test(
        'une ré-écriture locale pendant la sync n est pas purgée par erreur '
        '(purge par seq)', () async {
      await enqueue(SyncEntity.sale, 's1', data: {'v': 1});
      final pushed = await repo.pending();

      // Pendant le push, l app ré-écrit s1 (LocalWrite remplace l entrée et lui
      // attribue un nouveau seq).
      await enqueue(SyncEntity.sale, 's1', data: {'v': 2});

      // Le résultat confirme l ANCIENNE version poussée.
      await repo.purgeConfirmed(
        pushed: pushed,
        results: [result(SyncEntity.sale, 's1', 'applied')],
      );

      // La version récente (v:2) doit subsister pour être synchronisée.
      final remaining = await repo.pendingChanges();
      expect(remaining.single.id, 's1');
      expect(remaining.single.data['v'], 2);
    });
  });
}
