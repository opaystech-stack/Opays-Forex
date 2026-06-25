import 'package:freezed_annotation/freezed_annotation.dart';

part 'store.freezed.dart';

/// Store — Boutique appartenant à un Tenant (miroir local immuable).
///
/// Couche `domain` pure : aucune dépendance base de données ou réseau.
/// Toute donnée métier (vente, stock, client, crédit) est rattachée à une
/// Boutique via `storeId`, garantissant l'isolation multi-boutique.
@freezed
class Store with _$Store {
  const factory Store({
    required String id,
    required String name,
    required String tenantId,
    required DateTime updatedAt,
  }) = _Store;
}
