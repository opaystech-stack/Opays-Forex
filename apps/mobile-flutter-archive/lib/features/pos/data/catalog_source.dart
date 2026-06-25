import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/db/app_database.dart';
import '../../../core/providers.dart';
import '../../../domain/money.dart';
import '../domain/pos_models.dart';

/// CatalogSource — lecture **offline-first** du Catalogue produit depuis le
/// Stockage_Local.
///
/// Le Catalogue est lu exclusivement en local (SQLite/Drift), source de vérité
/// primaire : aucun appel réseau, aucun chargement bloquant (R10.4). Il alimente
/// aussi bien la Caisse manuelle que la dictée vocale (rapprochement des produits
/// par le `TranscriptParser`).
// ignore: one_member_abstracts
abstract class CatalogSource {
  /// Produits de la Boutique_Active (filtrage multi-boutique, R10.6). Retourne
  /// une liste vide si la boutique n'a pas encore de produit.
  Future<List<PosProduct>> productsForStore(String storeId);
}

/// Implémentation Drift de [CatalogSource], adossée à la table `Products`.
class DriftCatalogSource implements CatalogSource {
  DriftCatalogSource(this._db);

  final AppDatabase _db;

  @override
  Future<List<PosProduct>> productsForStore(String storeId) async {
    final query = _db.select(_db.products);
    if (storeId.isNotEmpty) {
      query.where((t) => t.storeId.equals(storeId));
    }
    final rows = await query.get();
    return rows
        .map(
          (row) => PosProduct(
            id: row.id,
            name: row.name,
            unitPriceMinor: row.sellingPriceMinor,
            currency: currencyFromCode(row.currency),
          ),
        )
        .toList(growable: false);
  }
}

/// Source du Catalogue local, adossée au Stockage_Local Drift.
final catalogSourceProvider = Provider<CatalogSource>(
  (ref) => DriftCatalogSource(ref.watch(appDatabaseProvider)),
);
