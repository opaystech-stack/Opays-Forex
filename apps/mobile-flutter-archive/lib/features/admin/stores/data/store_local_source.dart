import 'package:drift/drift.dart';

// La table Drift `Stores` génère une classe-ligne `Store` qui entrerait en
// collision avec l'entité domain `Store`. On masque la classe générée : la
// source ne manipule l'entité domain `Store` qu'en sortie, les lignes Drift
// étant inférées dans le `.map(...)`.
import '../../../../core/db/app_database.dart' hide Store;
import '../../../../domain/entities/store.dart';

/// Source de données LOCALE des Boutiques (couche `data`).
///
/// Lecture **exclusivement** depuis le Stockage_Local (SQLite/Drift) : aucun
/// appel réseau, jamais de chargement bloquant. C'est la garantie offline-first
/// du Selecteur_Boutiques (R6.2, R6.3).
///
/// Toutes les requêtes sont **filtrées par `tenantId`**, ce qui assure
/// l'isolation multi-tenant : seules les Boutiques du Tenant authentifié sont
/// jamais retournées (R6.5, cross-cutting multi-tenant).
// ignore: one_member_abstracts
abstract class StoreLocalSource {
  /// Renvoie les Boutiques du Tenant [tenantId] depuis le Stockage_Local,
  /// triées par nom pour un affichage déterministe.
  Future<List<Store>> storesForTenant(String tenantId);
}

/// Implémentation Drift de [StoreLocalSource] adossée à la table `Stores`.
class DriftStoreLocalSource implements StoreLocalSource {
  DriftStoreLocalSource(this._db);

  final AppDatabase _db;

  @override
  Future<List<Store>> storesForTenant(String tenantId) async {
    if (tenantId.isEmpty) return const <Store>[];

    final query = _db.select(_db.stores)
      ..where((t) => t.tenantId.equals(tenantId))
      ..orderBy([(t) => OrderingTerm(expression: t.name)]);

    final rows = await query.get();
    return rows
        .map(
          (r) => Store(
            id: r.id,
            name: r.name,
            tenantId: r.tenantId,
            updatedAt: r.updatedAt,
          ),
        )
        .toList(growable: false);
  }
}
