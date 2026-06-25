import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/tenant_scope.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_error.dart';
import '../../../core/providers.dart';
import '../../admin/stores/application/store_selector_controller.dart';
import '../domain/order_link.dart';

/// OrderLinkRepository — Liens_Commande WhatsApp (couche `data`).
///
/// ## Rôle
/// - `create(productId)` : génère un Lien_Commande via `POST /stores/order-links`
///   (R12.1) et retourne l'identifiant + l'URL publique à partager (R12.2).
/// - `listMine()` : liste les Liens_Commande existants via
///   `GET /stores/order-links` (R12.3).
///
/// ## Isolation multi-tenant / multi-boutique (R12.5)
/// La génération est restreinte à la **Boutique_Active du Tenant authentifié** :
/// le repository exige un [storeId] non vide (la Boutique_Active fournie par
/// [activeStoreIdProvider], cf. tâche 6.1) avant tout appel `POST`. Le Tenant est
/// quant à lui résolu côté Backend à partir du jeton JWT injecté par l'`ApiClient`
/// (tâche 17.3) : seuls les liens du Tenant authentifié sont jamais créés ou
/// retournés, sans qu'aucun identifiant de Tenant ne transite en clair depuis le
/// client.
///
/// ## Gestion d'échec (R12.4)
/// En cas d'échec Backend, le repository lève une [OrderLinkException] porteuse
/// d'un message **français** générique (sans détail technique sensible), ce qui
/// permet à la couche présentation d'informer et de proposer une nouvelle
/// tentative sans état local corrompu.
class OrderLinkRepository {
  OrderLinkRepository(this._api, {required this.storeId});

  final ApiClient _api;

  /// Identifiant de la Boutique_Active à laquelle rattacher la génération de
  /// Liens_Commande (R12.5). Chaîne vide si aucune Boutique n'est active.
  final String storeId;

  /// Portée d'isolation partagée (Boutique_Active) : source unique de la garde
  /// d'isolation multi-boutique appliquée par le repository (R12.5, OWASP A01).
  /// Le Tenant est résolu côté Backend via le JWT, il n'est donc pas porté ici.
  TenantScope get _scope => TenantScope(tenantId: '', storeId: storeId);

  /// Crée un Lien_Commande pour [productId] via `POST /stores/order-links`
  /// (R12.1), restreint à la Boutique_Active du Tenant (R12.5).
  ///
  /// Lève [ArgumentError] si [productId] est vide, [OrderLinkException] si aucune
  /// Boutique_Active n'est sélectionnée ou si la création échoue côté Backend.
  Future<OrderLinkCreation> create(String productId) async {
    final trimmed = productId.trim();
    if (trimmed.isEmpty) {
      throw ArgumentError.value(
        productId,
        'productId',
        'Le produit est obligatoire pour générer un lien de commande',
      );
    }
    _requireActiveStore();

    try {
      final res = await _api.dio.post<Map<String, dynamic>>(
        '/stores/order-links',
        // `storeId` borne la génération à la Boutique_Active (R12.5) ; le Tenant
        // est déduit du jeton JWT côté Backend.
        data: <String, dynamic>{'productId': trimmed, 'storeId': storeId},
      );
      return OrderLinkCreation.fromJson(res.data ?? const {});
    } on Object catch (error) {
      throw OrderLinkException(mapApiErrorToFrenchMessage(error));
    }
  }

  /// Liste les Liens_Commande existants de la Boutique_Active via
  /// `GET /stores/order-links` (R12.3), restreints au Tenant authentifié.
  ///
  /// Retourne une liste vide si aucune Boutique n'est active. Lève
  /// [OrderLinkException] (message français) en cas d'échec Backend.
  Future<List<OrderLink>> listMine() async {
    if (!_scope.hasActiveStore) return const <OrderLink>[];

    try {
      final res = await _api.dio.get<List<dynamic>>('/stores/order-links');
      return (res.data ?? const [])
          .cast<Map<String, dynamic>>()
          .map(OrderLink.fromJson)
          .toList(growable: false);
    } on Object catch (error) {
      throw OrderLinkException(mapApiErrorToFrenchMessage(error));
    }
  }

  /// Garde-fou d'isolation : une Boutique_Active est requise pour générer un
  /// Lien_Commande (R12.5).
  void _requireActiveStore() {
    if (!_scope.hasActiveStore) {
      throw const OrderLinkException(
        'Sélectionnez une boutique active avant de générer un lien de commande.',
      );
    }
  }
}

/// Provider du `OrderLinkRepository`, lié au client HTTP partagé et à la
/// Boutique_Active courante ([activeStoreIdProvider], tâche 6.1) pour garantir
/// l'isolation multi-boutique de la génération (R12.5).
final orderLinkRepositoryProvider = Provider<OrderLinkRepository>((ref) {
  return OrderLinkRepository(
    ref.watch(apiClientProvider),
    storeId: ref.watch(activeStoreIdProvider),
  );
});

/// Liste réactive des Liens_Commande de la Boutique_Active du Tenant
/// authentifié, via `GET /stores/order-links` (R12.3).
final orderLinksListProvider = FutureProvider<List<OrderLink>>((ref) {
  return ref.watch(orderLinkRepositoryProvider).listMine();
});
