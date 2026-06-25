import 'dart:convert';

import 'package:drift/drift.dart';

import '../db/app_database.dart';
import 'sync_models.dart';

/// Une entrée de la File_Sync lue depuis le Stockage_Local.
///
/// Associe le numéro de séquence FIFO ([seq], clé d'auto-incrément de la table
/// `PendingSync`) au [SyncChange] reconstruit depuis le payload persisté. Le
/// [seq] est conservé pour permettre une purge ciblée et sûre des seules
/// entrées effectivement poussées et confirmées (voir
/// [SyncQueueRepository.purgeConfirmed]).
class PendingSyncEntry {
  const PendingSyncEntry({required this.seq, required this.change});

  /// Numéro de séquence FIFO (ordre d'insertion dans la File_Sync).
  final int seq;

  /// Modification locale à pousser vers le Backend.
  final SyncChange change;
}

/// SyncQueueRepository — accès offline-first à la File_Sync (`PendingSync`).
///
/// ## Rôle
/// Le repository expose la File_Sync persistante (table Drift `PendingSync`)
/// au cycle de synchronisation (`SyncClient`) selon trois opérations :
///
/// 1. **Lecture FIFO** ([pending] / [pendingChanges]) — relit les modifications
///    en attente dans leur ordre d'insertion (`seq` croissant), garantissant que
///    les écritures les plus anciennes sont poussées en premier (R17.2).
/// 2. **Purge des éléments confirmés** ([purgeConfirmed]) — retire de la file les
///    seules modifications dont le Backend a confirmé le traitement (statut
///    `applied` ou `skipped`).
/// 3. **Conservation / retry des échecs** — toute modification non confirmée
///    (échec réseau, statut `conflict`, ou simplement absente de la réponse) est
///    laissée dans la file et sera de nouveau lue (donc retentée) au prochain
///    cycle de synchronisation (R17.5, Property 23).
///
/// ## Garantie offline-first (non négociable)
/// Une modification locale n'est JAMAIS supprimée silencieusement : elle ne
/// quitte la file que sur confirmation explicite du Backend. Les conflits, qui
/// requièrent une revue (`needsReview`), restent en file conformément à la
/// Property 23 (« échec OU conflit → reste en File_Sync et est retentée »).
///
/// ## Purge sûre par `seq`
/// La purge cible les lignes par leur [PendingSyncEntry.seq] (snapshot lu avant
/// le push), et non par couple (`entity`, `recordId`). Ainsi, si une nouvelle
/// écriture locale ré-enfile le même enregistrement pendant la synchronisation
/// (le `LocalWrite` remplace l'entrée et lui attribue un nouveau `seq`), cette
/// écriture récente n'est pas purgée par erreur : seule l'entrée réellement
/// poussée et confirmée est retirée.
class SyncQueueRepository {
  SyncQueueRepository(this._db);

  final AppDatabase _db;

  /// Lit les modifications en attente dans l'ordre FIFO (`seq` croissant).
  ///
  /// Retourne chaque entrée avec son [PendingSyncEntry.seq] afin de permettre
  /// une purge ciblée après confirmation. [limit] permet le batching (priorité
  /// aux écritures les plus anciennes) ; `null` lit toute la file.
  Future<List<PendingSyncEntry>> pending({int? limit}) async {
    final query = _db.select(_db.pendingSync)
      ..orderBy([(t) => OrderingTerm.asc(t.seq)]);
    if (limit != null && limit > 0) {
      query.limit(limit);
    }
    final rows = await query.get();
    return rows.map(_toEntry).toList(growable: false);
  }

  /// Variante de [pending] ne renvoyant que les [SyncChange] (ordre FIFO),
  /// directement consommables par `SyncClient.push`.
  Future<List<SyncChange>> pendingChanges({int? limit}) async {
    final entries = await pending(limit: limit);
    return entries.map((e) => e.change).toList(growable: false);
  }

  /// Nombre de modifications actuellement en attente dans la File_Sync.
  ///
  /// Sert à alimenter l'indicateur de statut non bloquant (R17.3).
  Future<int> count() async {
    final countExp = _db.pendingSync.seq.count();
    final query = _db.selectOnly(_db.pendingSync)..addColumns([countExp]);
    final row = await query.getSingle();
    return row.read(countExp) ?? 0;
  }

  /// Purge de la file les modifications confirmées par le Backend.
  ///
  /// - [pushed] : le snapshot des entrées lues puis envoyées (avec leur `seq`).
  /// - [results] : les résultats renvoyés par `POST /sync/push`.
  ///
  /// Une entrée est purgée si et seulement si elle correspond à un
  /// [SyncChangeResult] confirmé (`applied` ou `skipped`). Les statuts `conflict`
  /// et les entrées sans résultat (échec/timeout) sont conservés pour retry
  /// (R17.5, Property 23). Retourne le nombre de lignes effectivement purgées.
  Future<int> purgeConfirmed({
    required List<PendingSyncEntry> pushed,
    required List<SyncChangeResult> results,
  }) async {
    if (pushed.isEmpty || results.isEmpty) return 0;

    final confirmedSeqs = <int>[];
    for (final entry in pushed) {
      final result = _matchResult(entry, results);
      if (result != null && _isConfirmed(result)) {
        confirmedSeqs.add(entry.seq);
      }
    }
    if (confirmedSeqs.isEmpty) return 0;

    return (_db.delete(_db.pendingSync)
          ..where((t) => t.seq.isIn(confirmedSeqs)))
        .go();
  }

  /// Vide entièrement la File_Sync (réservé aux scénarios de réinitialisation,
  /// p. ex. déconnexion/effacement local). N'est pas utilisé par le cycle de
  /// synchronisation normal, qui ne purge que les éléments confirmés.
  Future<int> clear() => _db.delete(_db.pendingSync).go();

  /// Une modification est « confirmée » lorsque le Backend l'a définitivement
  /// traitée : `applied` (acceptée) ou `skipped` (déjà connue / no-op,
  /// idempotence). Un `conflict` n'est pas confirmé : il requiert une revue et
  /// reste en file (Property 23).
  bool _isConfirmed(SyncChangeResult result) {
    return result.status == 'applied' || result.status == 'skipped';
  }

  /// Retrouve le résultat correspondant à une entrée par couple
  /// (`entity` wire, `recordId`) — clé stable garantie unique par `LocalWrite`.
  SyncChangeResult? _matchResult(
    PendingSyncEntry entry,
    List<SyncChangeResult> results,
  ) {
    final wire = syncEntityWire(entry.change.entity);
    for (final result in results) {
      if (result.id == entry.change.id && result.entity == wire) {
        return result;
      }
    }
    return null;
  }

  /// Reconstruit une [PendingSyncEntry] depuis une ligne Drift.
  PendingSyncEntry _toEntry(PendingSyncData row) {
    return PendingSyncEntry(
      seq: row.seq,
      change: SyncChange(
        entity: syncEntityFromWire(row.entity),
        id: row.recordId,
        updatedAt: row.updatedAt,
        data: _decodePayload(row.payloadJson),
      ),
    );
  }

  /// Décode le payload JSON persisté en `Map<String, dynamic>`.
  ///
  /// Tolère un JSON absent/corrompu (retombe sur une map vide) afin de ne jamais
  /// bloquer la relecture de la file — l'entrée reste poussable et le Backend
  /// reste juge de sa validité.
  static Map<String, dynamic> _decodePayload(String payloadJson) {
    if (payloadJson.trim().isEmpty) return <String, dynamic>{};
    try {
      final decoded = jsonDecode(payloadJson);
      if (decoded is Map<String, dynamic>) return decoded;
      if (decoded is Map) {
        return decoded.map((key, value) => MapEntry('$key', value));
      }
    } on FormatException {
      // Payload corrompu : on ignore et on retourne une map vide.
    }
    return <String, dynamic>{};
  }
}
