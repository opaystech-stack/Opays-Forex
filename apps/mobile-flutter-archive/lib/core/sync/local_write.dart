import 'dart:convert';

import 'package:drift/drift.dart';
import 'package:uuid/uuid.dart';

import '../db/app_database.dart';
import 'sync_models.dart';

/// LocalWrite — point d'écriture offline-first UNIQUE de l'App_Mobile (Gatekeeper).
///
/// ## Rôle
/// Toute opération métier mutante (création de produit cold-start, vente +
/// mouvement de stock, client, crédit, remboursement) DOIT passer par ce helper.
/// Il garantit le patron offline-first non négociable d'OpaysBiz :
///
/// 1. **Écriture locale d'abord** — la donnée est persistée dans le Stockage_Local
///    (SQLite/Drift) et réussit sans aucune dépendance réseau (R10.1, R17.1).
/// 2. **Puis mise en File_Sync** — exactement **une** entrée `PendingSync` est
///    créée par enregistrement affecté (R4.4, R13.1, R14.1, R15.3).
///
/// ## Atomicité (garde-fou Gatekeeper)
/// L'écriture locale et la mise en file sont exécutées dans **une seule
/// transaction Drift** : soit les deux réussissent, soit aucune n'est appliquée.
/// Il est ainsi impossible d'avoir une donnée locale sans son entrée de sync (ou
/// l'inverse). C'est le SEUL endroit qui combine écriture locale + enqueue ; la
/// saisie vocale ne doit jamais écrire la base directement — elle passe par un
/// `SaleDraft` confirmé, puis par ce `LocalWrite`.
///
/// ## Idempotence / anti-doublon
/// L'`id` (UUID) stable de chaque enregistrement est réutilisé comme clé de sync :
/// si un même enregistrement est ré-écrit avant d'avoir été synchronisé, son
/// entrée `PendingSync` est **remplacée** (et non dupliquée). Le backend peut
/// ainsi dédupliquer les retries via cette clé stable (cohérent avec l'exigence
/// OHADA anti double-paiement).
class LocalWrite {
  LocalWrite(this._db, {Uuid? uuid}) : _uuid = uuid ?? const Uuid();

  final AppDatabase _db;
  final Uuid _uuid;

  /// Génère un identifiant UUID v4 stable pour un nouvel enregistrement.
  ///
  /// Centralise la génération d'`id` afin que la même clé serve à la fois de
  /// clé primaire locale et de clé de synchronisation (idempotence).
  String newId() => _uuid.v4();

  /// Persiste une écriture locale puis met les changements en File_Sync, de
  /// façon **atomique** (une seule transaction Drift).
  ///
  /// - [write] : effectue la ou les mutations locales (INSERT/UPDATE) sur la base.
  ///   Toutes les requêtes exécutées sur [AppDatabase] dans ce callback font
  ///   partie de la transaction.
  /// - [changes] : la liste des changements à enfiler. Exactement une entrée
  ///   `PendingSync` est garantie par enregistrement (`entity` + `id`).
  ///
  /// Si [write] échoue, aucun changement n'est enfilé (rollback complet) ; si
  /// l'enfilement échoue, l'écriture locale est annulée.
  Future<void> commit({
    required Future<void> Function() write,
    required List<SyncChange> changes,
  }) {
    return _db.transaction(() async {
      await write();
      for (final change in changes) {
        await _enqueue(change);
      }
    });
  }

  /// Cas courant : un seul enregistrement affecté.
  ///
  /// Persiste l'écriture locale et enfile exactement une entrée `PendingSync`
  /// pour l'enregistrement (`entity`, `id`).
  Future<void> commitOne({
    required Future<void> Function() write,
    required SyncEntity entity,
    required String id,
    required Map<String, dynamic> data,
    DateTime? updatedAt,
  }) {
    return commit(
      write: write,
      changes: [
        SyncChange(
          entity: entity,
          id: id,
          updatedAt: updatedAt ?? DateTime.now().toUtc(),
          data: data,
        ),
      ],
    );
  }

  /// Enfile (ou remplace) exactement une entrée `PendingSync` pour le couple
  /// (`entity`, `recordId`). Doit être appelé à l'intérieur d'une transaction.
  Future<void> _enqueue(SyncChange change) async {
    final wire = syncEntityWire(change.entity);

    // Anti-doublon : supprimer toute entrée en attente non encore poussée pour
    // ce même enregistrement, afin de garantir exactement une entrée par
    // enregistrement affecté (la clé de sync = l'UUID stable de l'enregistrement).
    await (_db.delete(_db.pendingSync)
          ..where((t) => t.entity.equals(wire) & t.recordId.equals(change.id)))
        .go();

    await _db.into(_db.pendingSync).insert(
          PendingSyncCompanion.insert(
            entity: wire,
            recordId: change.id,
            updatedAt: change.updatedAt,
            payloadJson: jsonEncode(change.data),
          ),
        );
  }
}
