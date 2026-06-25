import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/db/app_database.dart';
import '../../../core/providers.dart';
import '../../../core/sync/local_write.dart';
import '../../../core/sync/sync_models.dart';
import 'ocr_service.dart';

/// Produit révisé, prêt à être ajouté au Catalogue à l'issue de la révision
/// du cold-start (import fichier ou photo de facture).
///
/// Volontairement immuable et minimal : il ne porte que les champs nécessaires
/// à la création d'une ligne `Products` locale. La révision (édition des
/// libellés, prix, suppression de lignes douteuses) est faite en amont par la
/// couche `application` (`ColdStartController`) à partir des [OcrInvoiceLine].
class ReviewedProduct {
  const ReviewedProduct({
    required this.name,
    required this.sellingPriceMinor,
    this.id,
    this.sku,
    this.category,
    this.currency = 'USD',
    this.lowStockThreshold = 0,
  });

  /// Construit un [ReviewedProduct] depuis une ligne extraite par le Service_OCR.
  ///
  /// Le prix unitaire extrait devient le prix de vente initial (révisable en
  /// amont). La devise provient du résultat OCR.
  factory ReviewedProduct.fromOcrLine(
    OcrInvoiceLine line, {
    required String currency,
  }) {
    return ReviewedProduct(
      name: line.label,
      sellingPriceMinor: line.unitPriceMinor,
      currency: currency,
    );
  }

  /// Identifiant stable optionnel. Si absent, le repository en génère un (UUID)
  /// réutilisé comme clé de synchronisation (idempotence).
  final String? id;

  /// Référence produit (SKU). Si absente, une référence locale est dérivée de
  /// l'identifiant à l'insertion.
  final String? sku;

  /// Libellé du produit.
  final String name;

  /// Catégorie optionnelle.
  final String? category;

  /// Prix de vente en plus petite unité monétaire (entier, jamais de flottant).
  final int sellingPriceMinor;

  /// Devise du prix de vente.
  final String currency;

  /// Seuil d'alerte de stock bas.
  final int lowStockThreshold;

  /// Copie modifiée, utilisée par la révision du cold-start
  /// (`ColdStartController`) pour éditer un libellé ou un prix avant
  /// confirmation, sans muter l'instance d'origine.
  ReviewedProduct copyWith({
    String? id,
    String? sku,
    String? name,
    String? category,
    int? sellingPriceMinor,
    String? currency,
    int? lowStockThreshold,
  }) {
    return ReviewedProduct(
      id: id ?? this.id,
      sku: sku ?? this.sku,
      name: name ?? this.name,
      category: category ?? this.category,
      sellingPriceMinor: sellingPriceMinor ?? this.sellingPriceMinor,
      currency: currency ?? this.currency,
      lowStockThreshold: lowStockThreshold ?? this.lowStockThreshold,
    );
  }
}

/// CatalogRepository — ajout offline-first des produits du cold-start (R4.4).
///
/// ## Rôle
/// À la confirmation de la liste de produits révisée (issue de l'import fichier
/// ou de la photo de facture, R4.3/R5.3), insère les produits dans le
/// Stockage_Local **et** crée les entrées File_Sync correspondantes (R4.4).
///
/// ## Offline-first (Property 8)
/// L'écriture passe par l'unique helper [LocalWrite] : persistance locale
/// d'abord (sans aucune dépendance réseau), puis mise en File_Sync de façon
/// atomique. Exactement **une** entrée `PendingSync` est créée par produit
/// affecté ; l'`id` (UUID) stable de chaque produit sert de clé de
/// synchronisation (idempotence / anti-doublon lors des retries).
///
/// ## Attribution Boutique / Tenant
/// Chaque produit est rattaché à la `Boutique_Active` courante (`storeId`).
/// L'attribution au Tenant authentifié est garantie côté Backend via le JWT
/// joint à chaque appel de synchronisation ; aucun `tenantId` n'est donc fixé
/// localement par le client.
class CatalogRepository {
  CatalogRepository(this._db, this._localWrite);

  final AppDatabase _db;
  final LocalWrite _localWrite;

  /// Insère les [products] révisés dans le Catalogue local et enfile une entrée
  /// File_Sync par produit (R4.4).
  ///
  /// - [storeId] : identifiant de la `Boutique_Active` à laquelle rattacher les
  ///   produits (R10.6 / isolation multi-boutique).
  ///
  /// Retourne la liste des identifiants (UUID stables) des produits créés, dans
  /// l'ordre fourni. Une liste [products] vide est un no-op (aucune écriture,
  /// aucune entrée File_Sync) et retourne une liste vide.
  Future<List<String>> confirmProducts(
    List<ReviewedProduct> products, {
    required String storeId,
  }) async {
    if (products.isEmpty) return const <String>[];

    final now = DateTime.now().toUtc();

    // Préparer les enregistrements + leurs changements de sync de façon
    // déterministe AVANT d'ouvrir la transaction, afin de garantir exactement
    // une entrée File_Sync par produit affecté.
    final rows = <ProductsCompanion>[];
    final changes = <SyncChange>[];
    final ids = <String>[];

    for (final product in products) {
      final id = (product.id != null && product.id!.trim().isNotEmpty)
          ? product.id!.trim()
          : _localWrite.newId();
      final sku = (product.sku != null && product.sku!.trim().isNotEmpty)
          ? product.sku!.trim()
          : _defaultSku(id);

      ids.add(id);
      rows.add(
        ProductsCompanion.insert(
          id: id,
          sku: sku,
          name: product.name,
          category: Value(product.category),
          sellingPriceMinor: product.sellingPriceMinor,
          currency: Value(product.currency),
          lowStockThreshold: Value(product.lowStockThreshold),
          storeId: Value(storeId),
          updatedAt: now,
        ),
      );
      changes.add(
        SyncChange(
          entity: SyncEntity.product,
          id: id,
          updatedAt: now,
          data: <String, dynamic>{
            'sku': sku,
            'name': product.name,
            'category': product.category,
            'sellingPriceMinor': product.sellingPriceMinor,
            'currency': product.currency,
            'storeId': storeId,
          },
        ),
      );
    }

    await _localWrite.commit(
      write: () async {
        for (final row in rows) {
          await _db.into(_db.products).insert(row);
        }
      },
      changes: changes,
    );

    return ids;
  }

  /// Référence locale dérivée de l'identifiant lorsqu'aucun SKU n'est fourni.
  ///
  /// Alignée sur le repli du Backend (`SYNC-XXXXXXXX`) afin que la fiche produit
  /// reste cohérente après synchronisation.
  static String _defaultSku(String id) {
    final compact = id.replaceAll('-', '');
    final take = compact.length < 8 ? compact.length : 8;
    return 'CS-${compact.substring(0, take).toUpperCase()}';
  }
}

/// Helper d'écriture offline-first partagé (Gatekeeper unique).
final localWriteProvider = Provider<LocalWrite>(
  (ref) => LocalWrite(ref.watch(appDatabaseProvider)),
);

/// CatalogRepository partagé pour l'amorçage du stock « cold start » (R4.4).
final catalogRepositoryProvider = Provider<CatalogRepository>(
  (ref) => CatalogRepository(
    ref.watch(appDatabaseProvider),
    ref.watch(localWriteProvider),
  ),
);
