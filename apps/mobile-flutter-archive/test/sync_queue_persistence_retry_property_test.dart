import 'package:drift/native.dart';
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/core/sync/sync_models.dart';
import 'package:opaysbiz/core/sync/sync_queue_repository.dart';

/// Test de propriété — Feature: mobile-merchant-suite, Property 23.
///
/// **Property 23 : Persistance et retry des modifications non confirmées.**
/// *Pour toute* modification dont la synchronisation n'est pas confirmée (échec
/// ou conflit), la modification reste dans la File_Sync et sera de nouveau
/// tentée à la prochaine détection réseau. Symétriquement, toute modification
/// confirmée (`applied` ou `skipped`) est purgée de la file.
///
/// **Validates: Requirements 17.5**
///
/// Cible sous test : [SyncQueueRepository.purgeConfirmed] (tâche 16.1, couche
/// `core/sync`, offline-first). On utilise une base Drift **en mémoire** comme
/// Stockage_Local et le `LocalWrite` existant pour enfiler les modifications
/// (réutilisation de l'infrastructure, aucune simulation de la file).
///
/// Espace d'entrée généré : un ensemble arbitraire de modifications enfilées
/// (entités variées, identifiants uniques) croisé avec un ensemble arbitraire
/// de résultats de push mêlant les quatre issues possibles —
/// `applied` / `skipped` (confirmées) et `conflict` / absente (non confirmées).
/// Implémentation PBT : `glados` (≥ 100 itérations).
///
/// Invariants vérifiés à chaque itération :
/// 1. Toute entrée `applied`/`skipped` est purgée de la file.
/// 2. Toute entrée `conflict` ou absente des résultats (échec/timeout) reste en
///    file pour retry.
/// 3. L'ordre FIFO des modifications conservées est préservé (retry dans
///    l'ordre d'insertion).

/// Issue de synchronisation simulée pour une modification enfilée.
enum _Outcome { applied, skipped, conflict, missing }

extension _OutcomeX on _Outcome {
  /// `true` ssi le Backend a confirmé le traitement (purge attendue).
  bool get isConfirmed => this == _Outcome.applied || this == _Outcome.skipped;

  /// Statut « wire » renvoyé par `POST /sync/push` (null si la modification est
  /// absente de la réponse, simulant un échec/timeout réseau).
  String? get status {
    switch (this) {
      case _Outcome.applied:
        return 'applied';
      case _Outcome.skipped:
        return 'skipped';
      case _Outcome.conflict:
        return 'conflict';
      case _Outcome.missing:
        return null;
    }
  }
}

/// Spécification d'une modification générée : son entité et l'issue de sync
/// qu'on lui associe. L'identifiant est dérivé de l'index pour garantir
/// l'unicité (couple (`entity`, `id`) unique → pas de fusion anti-doublon).
class _ChangeSpec {
  const _ChangeSpec({required this.entity, required this.outcome});

  final SyncEntity entity;
  final _Outcome outcome;

  @override
  String toString() => '${syncEntityWire(entity)}:${outcome.name}';
}

extension _Property23Any on Any {
  /// Une entité de sync arbitraire parmi l'ensemble supporté.
  Generator<SyncEntity> get syncEntity => choose(SyncEntity.values);

  /// Une issue de synchronisation arbitraire (confirmée ou non).
  Generator<_Outcome> get outcome => choose(_Outcome.values);

  /// Une spécification de modification arbitraire (entité + issue).
  Generator<_ChangeSpec> get changeSpec => syncEntity.bind(
        (entity) => outcome.map(
          (outcome) => _ChangeSpec(entity: entity, outcome: outcome),
        ),
      );

  /// Un ensemble arbitraire de modifications (éventuellement vide).
  Generator<List<_ChangeSpec>> get changeSpecs => list(changeSpec);
}

void main() {
  Glados<List<_ChangeSpec>>(
    any.changeSpecs,
    // ignore: avoid_redundant_argument_values
    ExploreConfig(numRuns: 100),
  ).test('Feature: mobile-merchant-suite, Property 23', (specs) async {
    final db = AppDatabase(NativeDatabase.memory());
    final localWrite = LocalWrite(db);
    final repo = SyncQueueRepository(db);

    try {
      // Identifiants uniques par index : couple (entity, id) unique, donc aucune
      // fusion anti-doublon ne masque une modification (FIFO 1:1 préservé).
      final ids = <String>[
        for (var i = 0; i < specs.length; i++) 'rec-$i',
      ];

      // 1) Enfiler l'ensemble des modifications dans l'ordre (FIFO).
      for (var i = 0; i < specs.length; i++) {
        await localWrite.commit(
          write: () async {},
          changes: [
            SyncChange(
              entity: specs[i].entity,
              id: ids[i],
              updatedAt: DateTime.utc(2024),
              data: {'i': i},
            ),
          ],
        );
      }

      // 2) Snapshot poussé (ordre FIFO garanti par le repository).
      final pushed = await repo.pending();
      expect(pushed.map((e) => e.change.id), ids);

      // 3) Construire l'ensemble de résultats de push arbitraire : on omet les
      //    modifications `missing` (échec/timeout → aucun résultat renvoyé).
      final results = <SyncChangeResult>[
        for (var i = 0; i < specs.length; i++)
          if (specs[i].outcome.status != null)
            SyncChangeResult(
              id: ids[i],
              entity: syncEntityWire(specs[i].entity),
              status: specs[i].outcome.status!,
              needsReview: specs[i].outcome == _Outcome.conflict,
            ),
      ];

      // 4) Purge des seules modifications confirmées.
      final purged = await repo.purgeConfirmed(pushed: pushed, results: results);

      // Résultats attendus, calculés depuis la spécification.
      final expectedConfirmed = <String>[
        for (var i = 0; i < specs.length; i++)
          if (specs[i].outcome.isConfirmed) ids[i],
      ];
      final expectedRemaining = <String>[
        for (var i = 0; i < specs.length; i++)
          if (!specs[i].outcome.isConfirmed) ids[i],
      ];

      // Invariant 1 — toutes les confirmées (et seulement elles) sont purgées.
      expect(purged, expectedConfirmed.length);

      final remaining = await repo.pendingChanges();

      // Invariant 2 — les non confirmées (conflit OU absente) restent en file.
      expect(remaining.map((c) => c.id).toSet(), expectedRemaining.toSet());
      expect(await repo.count(), expectedRemaining.length);

      // Invariant 3 — ordre FIFO préservé pour le retry (ordre d'insertion).
      expect(remaining.map((c) => c.id).toList(), expectedRemaining);

      // Aucune confirmée ne subsiste dans la file.
      final remainingIds = remaining.map((c) => c.id).toSet();
      for (final id in expectedConfirmed) {
        expect(remainingIds.contains(id), isFalse);
      }
    } finally {
      await db.close();
    }
  });
}
