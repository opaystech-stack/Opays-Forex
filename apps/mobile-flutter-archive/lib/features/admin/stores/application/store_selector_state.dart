import '../../../../domain/entities/store.dart';

/// État immuable du Selecteur_Boutiques (couche `application`).
///
/// Décrit les Boutiques du Tenant authentifié chargées **depuis le
/// Stockage_Local** et la Boutique_Active courante. Aucun champ ne porte de
/// logique réseau : l'objet est purement réactif et consommé par l'UI ainsi que
/// par les repositories (filtrage par Boutique_Active).
class StoreSelectorState {
  const StoreSelectorState({
    this.stores = const <Store>[],
    this.activeStoreId,
    this.loaded = false,
  });

  /// État initial : aucune Boutique chargée, aucune Boutique_Active.
  static const StoreSelectorState initial = StoreSelectorState();

  /// Boutiques du Tenant authentifié, triées par nom (déjà filtrées par tenant
  /// au niveau de la source locale → isolation multi-tenant, R6.5).
  final List<Store> stores;

  /// Identifiant de la Boutique_Active courante, `null` si aucune Boutique.
  final String? activeStoreId;

  /// Vrai une fois le premier chargement local effectué (évite de présenter un
  /// état vide transitoire comme « pas de boutique »).
  final bool loaded;

  /// Boutique_Active résolue depuis [stores], ou `null` si aucune.
  Store? get activeStore {
    final id = activeStoreId;
    if (id == null) return null;
    for (final store in stores) {
      if (store.id == id) return store;
    }
    return null;
  }

  /// Nom de la Boutique_Active à afficher en permanence (R6.4) ; chaîne vide si
  /// aucune Boutique n'est encore disponible.
  String get activeStoreName => activeStore?.name ?? '';

  /// Vrai lorsque le Tenant possède plusieurs Boutiques : le Selecteur_Boutiques
  /// doit alors être proposé (R6.1).
  bool get hasMultipleStores => stores.length > 1;

  /// Vrai lorsque le Selecteur_Boutiques doit être affiché (plusieurs Boutiques).
  /// Avec une seule Boutique, aucun choix n'est présenté (R6.6).
  bool get showSelector => hasMultipleStores;

  StoreSelectorState copyWith({
    List<Store>? stores,
    String? activeStoreId,
    bool? loaded,
  }) {
    return StoreSelectorState(
      stores: stores ?? this.stores,
      activeStoreId: activeStoreId ?? this.activeStoreId,
      loaded: loaded ?? this.loaded,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is StoreSelectorState &&
          runtimeType == other.runtimeType &&
          _sameStores(other.stores) &&
          activeStoreId == other.activeStoreId &&
          loaded == other.loaded;

  bool _sameStores(List<Store> other) {
    if (stores.length != other.length) return false;
    for (var i = 0; i < stores.length; i++) {
      if (stores[i] != other[i]) return false;
    }
    return true;
  }

  @override
  int get hashCode =>
      Object.hash(Object.hashAll(stores), activeStoreId, loaded);

  @override
  String toString() =>
      'StoreSelectorState(stores: ${stores.length}, activeStoreId: $activeStoreId, loaded: $loaded)';
}
