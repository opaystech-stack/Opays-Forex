import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/data/tenant_scope.dart';
import '../../../../core/providers.dart';
import '../../../../domain/entities/store.dart';
import '../data/store_local_source.dart';
import 'store_selector_state.dart';

/// Contrôleur du Selecteur_Boutiques (couche `application`).
///
/// Charge les Boutiques du Tenant authentifié **exclusivement depuis le
/// Stockage_Local** via [StoreLocalSource] et gère la Boutique_Active. La
/// bascule entre Boutiques est purement locale : aucun appel réseau, aucun
/// chargement bloquant (R6.2, R6.3), dans le respect strict de l'offline-first.
///
/// Règles métier appliquées :
/// - auto-sélection silencieuse de l'unique Boutique lorsqu'il n'y en a qu'une
///   (R6.6) ;
/// - conservation d'une Boutique_Active valide à chaque rechargement local ;
/// - exposition permanente du nom de la Boutique_Active (R6.4, via l'état).
class StoreSelectorController extends StateNotifier<StoreSelectorState> {
  StoreSelectorController({
    required StoreLocalSource localSource,
    required String tenantId,
  })  : _localSource = localSource,
        _tenantId = tenantId,
        super(StoreSelectorState.initial);

  final StoreLocalSource _localSource;
  final String _tenantId;

  /// (Re)charge les Boutiques du Tenant depuis le Stockage_Local.
  ///
  /// Ne déclenche aucun appel réseau. La Boutique_Active est résolue ainsi :
  /// 1. si la sélection courante reste valide, elle est conservée ;
  /// 2. sinon, l'unique Boutique est auto-sélectionnée (R6.6) ;
  /// 3. sinon (plusieurs Boutiques), la première (ordre par nom) devient active
  ///    par défaut afin que son nom soit toujours affichable (R6.4), le
  ///    Selecteur_Boutiques restant proposé pour en changer (R6.1).
  Future<void> load() async {
    final stores = await _localSource.storesForTenant(_tenantId);
    final isolated = _onlyTenantStores(stores);
    state = StoreSelectorState(
      stores: isolated,
      activeStoreId: _resolveActiveId(isolated, state.activeStoreId),
      loaded: true,
    );
  }

  /// Filtre d'isolation multi-tenant appliqué dans la couche `application`
  /// (R6.5, OWASP A01 — Broken Access Control).
  ///
  /// La source locale filtre déjà par `tenantId` au niveau SQL ; ce second
  /// filtre est une **défense en profondeur** déléguée à l'unique [TenantScope]
  /// partagé par tous les repositories : aucune Boutique dont le `tenantId`
  /// diffère du Tenant authentifié ne peut atteindre l'affichage, même si la
  /// couche `data` venait à retourner une ligne d'un autre Tenant (régression,
  /// cache corrompu, source alternative). L'ordre relatif (par nom) issu de la
  /// source est préservé.
  List<Store> _onlyTenantStores(List<Store> stores) {
    return TenantScope.tenantOnly(_tenantId)
        .retainByTenant(stores, (s) => s.tenantId);
  }

  /// Bascule la Boutique_Active vers [storeId] **sans aucun accès réseau**.
  ///
  /// L'opération est ignorée si l'identifiant n'appartient pas aux Boutiques du
  /// Tenant chargées localement (garde-fou d'isolation, R6.5).
  void selectStore(String storeId) {
    if (storeId == state.activeStoreId) return;
    final exists = state.stores.any((s) => s.id == storeId);
    if (!exists) return;
    state = state.copyWith(activeStoreId: storeId);
  }

  /// Résout l'identifiant de Boutique_Active à appliquer après un chargement.
  static String? _resolveActiveId(List<Store> stores, String? current) {
    if (stores.isEmpty) return null;
    if (current != null && stores.any((s) => s.id == current)) {
      return current; // sélection courante toujours valide → conservée
    }
    // Une seule Boutique → auto-sélection (R6.6) ; sinon défaut = première.
    return stores.first.id;
  }
}

/// Provider du contrôleur du Selecteur_Boutiques.
///
/// Construit la source locale Drift à partir de [appDatabaseProvider] et lie le
/// contrôleur au Tenant authentifié ([currentTenantIdProvider]) pour garantir
/// l'isolation multi-tenant en lecture.
final storeSelectorControllerProvider =
    StateNotifierProvider<StoreSelectorController, StoreSelectorState>((ref) {
  final db = ref.watch(appDatabaseProvider);
  final tenantId = ref.watch(currentTenantIdProvider);
  return StoreSelectorController(
    localSource: DriftStoreLocalSource(db),
    tenantId: tenantId,
  );
});

/// Boutique_Active partagée, lue par tous les repositories pour filtrer les
/// données affichées (ventes, stock, clients, crédits) par Boutique.
///
/// Renvoie `null` tant qu'aucune Boutique n'est disponible pour le Tenant.
final activeStoreProvider = Provider<Store?>((ref) {
  return ref.watch(storeSelectorControllerProvider).activeStore;
});

/// Identifiant de la Boutique_Active, exposé séparément pour le filtrage par
/// `storeId` dans la couche `data`. Chaîne vide si aucune Boutique active.
final activeStoreIdProvider = Provider<String>((ref) {
  return ref.watch(storeSelectorControllerProvider).activeStoreId ?? '';
});

/// Portée d'isolation [TenantScope] partagée (Tenant authentifié +
/// Boutique_Active), source de vérité unique du filtre d'isolation appliqué par
/// **tous** les repositories (R6.3, R6.5, R7.6, R13.2, R13.5, R14.2, R18.2).
///
/// Combine [currentTenantIdProvider] et [activeStoreIdProvider] afin que la
/// règle d'isolation soit définie en un seul endroit (défense en profondeur
/// uniforme, OWASP A01) plutôt que dupliquée dans chaque couche `data`.
final tenantScopeProvider = Provider<TenantScope>((ref) {
  return TenantScope(
    tenantId: ref.watch(currentTenantIdProvider),
    storeId: ref.watch(activeStoreIdProvider),
  );
});
