/// Portée d'isolation multi-tenant / multi-boutique — domain/core **pur**.
///
/// `TenantScope` encode, en un seul endroit, le filtre d'isolation appliqué par
/// **tous** les repositories de l'App_Mobile (boutiques, employés, clients,
/// ventes, stock, crédits) : ne jamais exposer que les données du Tenant
/// authentifié et, lorsque c'est pertinent, de la Boutique_Active courante.
///
/// ## Pourquoi centraliser ?
/// Avant cette consolidation, chaque repository réimplémentait sa propre garde
/// (« si `tenantId`/`storeId` vide → ne rien retourner ») et son propre filtre
/// en mémoire (« ne garder que les éléments du Tenant »). Dupliquée, cette
/// logique risquait de diverger — une faille classique de contrôle d'accès
/// (OWASP A01 — Broken Access Control). `TenantScope` fournit l'unique source de
/// vérité de cette règle, garantissant une **défense en profondeur uniforme**
/// côté client.
///
/// ## Couche complémentaire, pas substitut
/// L'isolation est d'abord garantie côté Backend (filtrage par `TenantId` via le
/// JWT) et/ou par les requêtes SQL locales filtrées par `tenantId`/`storeId`.
/// `TenantScope` est une **seconde barrière** : même si une couche `data`
/// laissait fuiter une ligne d'un autre Tenant (régression, cache corrompu,
/// source alternative), le filtre en mémoire l'écarte avant tout affichage.
///
/// Volontairement **pur** : aucune dépendance Flutter, Drift ou réseau, afin de
/// rester trivialement testable et réutilisable par toutes les couches.
library;

import 'package:flutter/foundation.dart' show immutable;

/// Portée immuable (Tenant + Boutique_Active) appliquée aux lectures et aux
/// attributions d'écriture des repositories.
@immutable
class TenantScope {
  /// Construit une portée Tenant + Boutique.
  ///
  /// Les identifiants sont normalisés (trim) : un identifiant composé
  /// uniquement d'espaces est traité comme absent.
  TenantScope({required String tenantId, required String storeId})
      : tenantId = tenantId.trim(),
        storeId = storeId.trim();

  /// Construit une portée limitée au Tenant (sans dimension Boutique).
  ///
  /// Utile pour les ressources rattachées au Tenant mais pas à une Boutique
  /// précise (ex. liste des Boutiques elles-mêmes, employés).
  TenantScope.tenantOnly(String tenantId)
      : tenantId = tenantId.trim(),
        storeId = '';

  /// Identifiant du Tenant authentifié (chaîne vide si aucune session).
  final String tenantId;

  /// Identifiant de la Boutique_Active (chaîne vide si aucune Boutique active).
  final String storeId;

  /// `true` ssi un Tenant authentifié est présent.
  bool get hasTenant => tenantId.isNotEmpty;

  /// `true` ssi une Boutique_Active est sélectionnée.
  bool get hasActiveStore => storeId.isNotEmpty;

  /// `true` ssi la portée est complètement résolue pour une lecture **scopée par
  /// Boutique** : Tenant authentifié ET Boutique_Active présents.
  ///
  /// Les lectures par Boutique (clients, ventes, stock, crédits) doivent
  /// retourner un résultat vide tant que cette condition n'est pas remplie.
  bool get isStoreScoped => hasTenant && hasActiveStore;

  /// Décide si un élément portant [itemTenantId] est **admis** dans cette portée
  /// (défense en profondeur multi-tenant).
  ///
  /// - Si aucun Tenant n'est authentifié ([hasTenant] faux), rien n'est admis.
  /// - Un [itemTenantId] non nul est admis ssi il est **égal** au Tenant courant.
  /// - Un [itemTenantId] `null` (non attribué) est admis seulement si
  ///   [allowUnattributed] vaut `true` — utile lorsque l'autorité d'isolation
  ///   reste le Backend (l'enregistrement ne porte pas de Tenant explicite côté
  ///   client) ; il reste écarté par défaut.
  bool admitsTenant(String? itemTenantId, {bool allowUnattributed = false}) {
    if (!hasTenant) return false;
    if (itemTenantId == null) return allowUnattributed;
    return itemTenantId == tenantId;
  }

  /// Décide si un élément rattaché à [itemStoreId] est **admis** dans la
  /// Boutique_Active de cette portée (défense en profondeur multi-boutique).
  ///
  /// - Si aucune Boutique_Active n'est sélectionnée ([hasActiveStore] faux),
  ///   rien n'est admis.
  /// - Un [itemStoreId] non nul est admis ssi il est **égal** à la
  ///   Boutique_Active.
  /// - Un [itemStoreId] `null` est admis seulement si [allowUnattributed] vaut
  ///   `true`.
  bool admitsStore(String? itemStoreId, {bool allowUnattributed = false}) {
    if (!hasActiveStore) return false;
    if (itemStoreId == null) return allowUnattributed;
    return itemStoreId == storeId;
  }

  /// Filtre [items] en ne conservant que ceux dont le Tenant (extrait par
  /// [tenantOf]) est admis ([admitsTenant]). L'ordre relatif d'entrée est
  /// **préservé**. Retourne une liste non modifiable.
  List<T> retainByTenant<T>(
    Iterable<T> items,
    String? Function(T item) tenantOf, {
    bool allowUnattributed = false,
  }) {
    return items
        .where(
          (item) => admitsTenant(tenantOf(item), allowUnattributed: allowUnattributed),
        )
        .toList(growable: false);
  }

  /// Filtre [items] en ne conservant que ceux dont la Boutique (extraite par
  /// [storeOf]) est admise ([admitsStore]). L'ordre relatif d'entrée est
  /// **préservé**. Retourne une liste non modifiable.
  List<T> retainByStore<T>(
    Iterable<T> items,
    String? Function(T item) storeOf, {
    bool allowUnattributed = false,
  }) {
    return items
        .where(
          (item) => admitsStore(storeOf(item), allowUnattributed: allowUnattributed),
        )
        .toList(growable: false);
  }

  @override
  bool operator ==(Object other) =>
      other is TenantScope &&
      other.tenantId == tenantId &&
      other.storeId == storeId;

  @override
  int get hashCode => Object.hash(tenantId, storeId);

  @override
  String toString() => 'TenantScope(tenantId: $tenantId, storeId: $storeId)';
}
