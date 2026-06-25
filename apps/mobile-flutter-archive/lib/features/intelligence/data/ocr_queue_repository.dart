import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/tenant_scope.dart';
import '../../../core/db/app_database.dart';
import '../../../core/providers.dart';
import '../domain/ocr_request.dart';

/// OcrQueueRepository — couche `data` de la File_OCR **persistante** (R20).
///
/// Définit le contrat de mise en file, de restauration scopée et de purge des
/// demandes d'extraction OCR ([OcrRequest]). L'implémentation de référence
/// [DriftOcrQueueRepository] est adossée à la table Drift `OcrQueue` chiffrée
/// (SQLCipher), source de vérité offline-first survivant à la fermeture de
/// l'App_Mobile.
///
/// ## Offline-first (pilier non négociable)
/// Une demande OCR est persistée **immédiatement et localement** : aucune
/// dépendance réseau, jamais d'écran « connexion requise » ni de chargement
/// bloquant. L'extraction effective (appel au Service_OCR) est rejouée plus
/// tard, de façon opportuniste, à la détection réseau.
///
/// ## Cycle de vie d'une demande
/// 1. [enqueue] — la demande entre en file et y est persistée (R20.1) ; elle
///    survit au redémarrage (R20.2).
/// 2. [pending] — à la détection réseau (ou au démarrage), la file est restaurée
///    **à l'identique**, restreinte au Cloisonnement courant (R20.2, R20.5).
/// 3. [markProcessed] — après extraction réussie, la demande est retirée de la
///    file (R20.3).
/// 4. **Échec / timeout** — la demande **reste** en file pour une nouvelle
///    tentative ultérieure (R20.4) : aucune suppression n'a lieu tant que
///    [markProcessed] n'est pas appelé.
abstract class OcrQueueRepository {
  /// Met une demande d'extraction OCR en File_OCR persistante (R20.1).
  ///
  /// L'écriture est **idempotente** sur l'`id` : ré-enfiler une demande déjà
  /// présente la remplace plutôt que de la dupliquer (clé stable = `id`).
  Future<void> enqueue(OcrRequest request);

  /// Restaure les demandes en attente restreintes au Cloisonnement de [scope]
  /// (`tenant_id == Boss_ID` ET `store_id == active_store_id`, R20.2, R20.5).
  ///
  /// Les demandes sont retournées en ordre **FIFO** (création croissante) afin
  /// d'être rejouées dans l'ordre où elles ont été créées.
  Future<List<OcrRequest>> pending(TenantScope scope);

  /// Retire de la File_OCR la demande [id] après un traitement réussi (R20.3).
  ///
  /// Aucune erreur n'est levée si la demande n'existe plus (idempotent).
  Future<void> markProcessed(String id);
}

/// DriftOcrQueueRepository — implémentation offline-first de
/// [OcrQueueRepository] adossée à la table Drift `OcrQueue` (SQLCipher).
///
/// ## Persistance et survie au redémarrage (R20.1, R20.2)
/// Chaque [enqueue] insère une ligne dans `OcrQueue`. La table étant persistante
/// (et chiffrée), la file survit à la fermeture de l'App_Mobile et est restaurée
/// à l'identique par [pending].
///
/// ## Double cloisonnement non négociable (R20.5)
/// Chaque demande porte à la fois `tenantId` (= Boss_ID) **et** `storeId`
/// (= active_store_id). La restauration applique le filtre
/// `(tenant_id == Boss_ID) AND (store_id == active_store_id)` en SQL **et** en
/// mémoire via le [TenantScope] partagé (défense en profondeur, OWASP A01) : une
/// demande d'un autre Tenant ou d'une autre Boutique n'est jamais restaurée.
///
/// ## Conservation en cas d'échec (R20.4)
/// Aucune suppression n'a lieu hors de [markProcessed] : une extraction en échec
/// ou en timeout laisse la demande en file pour un rejeu ultérieur.
class DriftOcrQueueRepository implements OcrQueueRepository {
  DriftOcrQueueRepository(this._db);

  final AppDatabase _db;

  @override
  Future<void> enqueue(OcrRequest request) async {
    // Persistance immédiate, locale et idempotente (R20.1). La clé primaire `id`
    // garantit qu'un ré-enfilement de la même demande la remplace au lieu de la
    // dupliquer (rejeu après échec sans gonfler la file).
    await _db.into(_db.ocrQueue).insertOnConflictUpdate(
          OcrQueueCompanion.insert(
            id: request.id,
            tenantId: request.tenantId,
            storeId: request.storeId,
            kind: ocrKindCode(request.kind),
            localImagePath: request.localImagePath,
            attempts: Value(request.attempts),
            createdAt: request.createdAt,
          ),
        );
  }

  @override
  Future<List<OcrRequest>> pending(TenantScope scope) async {
    // Restauration scopée par Boutique : tant que le Tenant + la Boutique_Active
    // ne sont pas résolus, on ne restaure rien (R20.5). Chaque demande portant
    // OBLIGATOIREMENT tenant + store, une portée incomplète n'admet aucune
    // demande.
    if (!scope.isStoreScoped) return const <OcrRequest>[];

    final rows = await (_db.select(_db.ocrQueue)
          ..where(
            (t) =>
                t.tenantId.equals(scope.tenantId) &
                t.storeId.equals(scope.storeId),
          )
          ..orderBy([
            // FIFO : rejeu dans l'ordre de création (R20.2). OrderingMode.asc
            // est la valeur par défaut de OrderingTerm.
            (t) => OrderingTerm(expression: t.createdAt),
          ]))
        .get();

    final requests = rows.map(_fromRow);

    // Défense en profondeur via le [TenantScope] partagé (OWASP A01) : la requête
    // SQL filtre déjà par (tenantId, storeId) ; ce double filtre en mémoire
    // écarte une seconde fois toute demande hors Cloisonnement (R20.5).
    final byTenant = scope.retainByTenant(requests, (r) => r.tenantId);
    return scope.retainByStore(byTenant, (r) => r.storeId);
  }

  @override
  Future<void> markProcessed(String id) async {
    // Retrait après succès (R20.3). Idempotent : ne lève pas si l'`id` est absent.
    await (_db.delete(_db.ocrQueue)..where((t) => t.id.equals(id))).go();
  }

  /// Reconstruit l'entité domain immuable [OcrRequest] depuis une ligne Drift.
  ///
  /// Le type d'extraction est reconstruit depuis son code canonique persisté
  /// (`ocrKindFromCode`), garantissant qu'aucune valeur hors ensemble n'entre
  /// dans le domaine.
  OcrRequest _fromRow(OcrQueueData row) {
    return OcrRequest(
      id: row.id,
      tenantId: row.tenantId,
      storeId: row.storeId,
      kind: ocrKindFromCode(row.kind),
      localImagePath: row.localImagePath,
      createdAt: row.createdAt,
      attempts: row.attempts,
    );
  }
}

/// Provider du [OcrQueueRepository], adossé au Stockage_Local Drift partagé.
///
/// La portée d'isolation ([TenantScope]) est passée explicitement à `pending`
/// par l'appelant ; voir le `tenantScopeProvider` partagé pour la résolution
/// courante (Tenant authentifié + Boutique_Active).
final ocrQueueRepositoryProvider = Provider<OcrQueueRepository>((ref) {
  final db = ref.watch(appDatabaseProvider);
  return DriftOcrQueueRepository(db);
});
