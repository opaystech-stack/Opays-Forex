/// Utilitaire de visibilité RBAC (Role-Based Access Control) — domain/core pur.
///
/// Détermine si une fonction de l'App_Mobile doit être **visible et active**
/// pour un [MerchantRole] donné, ou au contraire **masquée / désactivée**.
///
/// Règle fondatrice (R7.5, R18.3, Property 12) : *l'App_Mobile rend une fonction
/// visible et active si et seulement si le Role autorise cette fonction ; sinon
/// elle est masquée ou désactivée.*
///
/// Ce module est volontairement **pur** : aucune dépendance Flutter, aucun I/O
/// réseau, aucune BDD. La même règle est partagée par tous les écrans afin que la
/// visibilité UI reste cohérente. C'est une **couche complémentaire** au contrôle
/// d'accès serveur (OWASP A01 — Broken Access Control) : masquer une fonction
/// côté mobile ne remplace jamais l'autorisation appliquée par le Backend.
library;

/// Les 7 rôles RBAC d'OpaysBiz, miroir exact de l'enum backend
/// (`apps/backend/src/common/auth/roles.enum.ts`), du plus puissant au plus
/// restreint.
///
/// Un même Commercant peut détenir un Role différent selon la Boutique ; ce type
/// représente le Role effectif dans la Boutique_Active courante.
enum MerchantRole {
  /// Équipe plateforme OpaysBiz. N'a PAS accès aux données financières sensibles
  /// des tenants (voir steering sécurité).
  superAdmin('SUPER_ADMIN', 'Super Admin'),

  /// Accès complet à l'Espace_Admin (boutiques, employés, abonnement).
  proprietaire('PROPRIETAIRE', 'Propriétaire'),

  /// Gestion opérationnelle d'une Boutique, sans les privilèges complets du
  /// Propriétaire.
  gestionnaire('GESTIONNAIRE', 'Gestionnaire'),

  /// Opérations de caisse et de vente uniquement.
  caissier('CAISSIER', 'Caissier'),

  /// Gestion du stock et des mouvements de stock.
  magasinier('MAGASINIER', 'Magasinier'),

  /// Suivi comptable et financier (crédits, factures, rapports financiers).
  comptable('COMPTABLE', 'Comptable'),

  /// Relation commerciale : clients, liens de commande, ventes.
  commercial('COMMERCIAL', 'Commercial');

  const MerchantRole(this.wireName, this.label);

  /// Nom technique partagé avec le Backend (valeur du JWT `role`).
  final String wireName;

  /// Libellé français affichable.
  final String label;

  /// Résout un [MerchantRole] depuis son [wireName] (ex. valeur du JWT).
  ///
  /// Retourne `null` si la valeur est inconnue : l'appelant doit alors traiter
  /// la session comme dépourvue d'autorisation (aucune fonction sensible).
  static MerchantRole? fromWireName(String? value) {
    if (value == null) return null;
    final normalized = value.trim().toUpperCase();
    for (final role in MerchantRole.values) {
      if (role.wireName == normalized) return role;
    }
    return null;
  }
}

/// Fonctions de l'App_Mobile soumises au contrôle de visibilité RBAC.
///
/// Chaque valeur représente une zone fonctionnelle dont l'accès dépend du Role.
/// Les fonctions non listées ici (ex. statut de synchronisation, écran principal)
/// sont considérées comme accessibles à tout Role authentifié.
enum AppFeature {
  /// Gestion des employés et des rôles (R7.x) — réservée au Propriétaire (R7.5).
  employeeManagement,

  /// Gestion de l'abonnement et des fonctions premium (R8.x).
  subscriptionManagement,

  /// Espace_Admin : sélecteur multi-boutiques et configuration de boutique (R6.x).
  storeManagement,

  /// Module Assurance (verrou réglementaire) affiché dans l'Espace_Admin (R9.x).
  insuranceModule,

  /// Caisse / point de vente : enregistrement des ventes (R10.x).
  pointOfSale,

  /// Vente vocale (dictée → panier).
  voiceSale,

  /// Facturation PDF et partage WhatsApp (R11.x).
  invoicing,

  /// Liens de commande produit WhatsApp (R12.x).
  orderLinks,

  /// Annuaire des clients (R13.x).
  customers,

  /// Prêts, crédits et remboursements — donnée financière sensible (R14.x, R15.x).
  credits,

  /// Gestion du stock et des mouvements de stock.
  stock,

  /// Rapports et tableau de bord financiers — donnée sensible.
  financialReports,
}

/// État de visibilité d'une fonction pour un Role donné.
///
/// Résultat immuable produit par [RbacGate]. Quand [allowed] est faux, l'UI doit
/// masquer ou désactiver la fonction ([shouldHide] / [shouldDisable]).
class FeatureVisibility {
  const FeatureVisibility({
    required this.role,
    required this.feature,
    required this.allowed,
  });

  /// Role évalué.
  final MerchantRole role;

  /// Fonction évaluée.
  final AppFeature feature;

  /// `true` ssi le [role] autorise la [feature] : la fonction est alors visible
  /// ET active.
  final bool allowed;

  /// `true` ssi la fonction doit être visible et active dans l'UI.
  bool get visible => allowed;

  /// `true` ssi la fonction doit être visible et active dans l'UI.
  bool get enabled => allowed;

  /// `true` ssi l'UI doit masquer la fonction (Role non autorisé).
  bool get shouldHide => !allowed;

  /// `true` ssi l'UI doit désactiver la fonction (Role non autorisé).
  ///
  /// Variante de [shouldHide] pour les écrans qui préfèrent afficher la fonction
  /// grisée plutôt que de la retirer entièrement (R18.3 autorise les deux).
  bool get shouldDisable => !allowed;

  @override
  bool operator ==(Object other) =>
      other is FeatureVisibility &&
      other.role == role &&
      other.feature == feature &&
      other.allowed == allowed;

  @override
  int get hashCode => Object.hash(role, feature, allowed);

  @override
  String toString() =>
      'FeatureVisibility(role: ${role.wireName}, feature: $feature, '
      'allowed: $allowed)';
}

/// RbacGate — logique de visibilité des fonctions selon le Role (domain pur).
///
/// Fonction **totale et déterministe** : pour tout couple (Role, fonction), elle
/// renvoie un verdict unique et stable, sans I/O ni dépendance widget. La matrice
/// d'autorisation ci-dessous est l'unique source de vérité côté mobile.
///
/// La matrice reflète la sémantique des rôles décrite dans les exigences :
/// le Propriétaire a l'accès complet ; le Gestionnaire couvre l'opérationnel sans
/// l'administration (employés, abonnement, boutiques) ; le Caissier est limité à
/// la caisse ; le Magasinier au stock ; le Comptable au financier ; le Commercial
/// à la relation client/ventes. Le Super Admin (équipe OpaysBiz) n'accède PAS aux
/// données financières sensibles des tenants (crédits, rapports financiers).
class RbacGate {
  const RbacGate._();

  /// Matrice d'autorisation : pour chaque Role, l'ensemble des fonctions permises.
  ///
  /// Toute fonction absente de l'ensemble d'un Role est interdite pour ce Role.
  static const Map<MerchantRole, Set<AppFeature>> _allowedFeatures = {
    MerchantRole.proprietaire: {
      AppFeature.employeeManagement,
      AppFeature.subscriptionManagement,
      AppFeature.storeManagement,
      AppFeature.insuranceModule,
      AppFeature.pointOfSale,
      AppFeature.voiceSale,
      AppFeature.invoicing,
      AppFeature.orderLinks,
      AppFeature.customers,
      AppFeature.credits,
      AppFeature.stock,
      AppFeature.financialReports,
    },
    MerchantRole.gestionnaire: {
      AppFeature.pointOfSale,
      AppFeature.voiceSale,
      AppFeature.invoicing,
      AppFeature.orderLinks,
      AppFeature.customers,
      AppFeature.credits,
      AppFeature.stock,
      AppFeature.financialReports,
    },
    MerchantRole.caissier: {
      AppFeature.pointOfSale,
      AppFeature.voiceSale,
      AppFeature.invoicing,
      AppFeature.customers,
    },
    MerchantRole.magasinier: {
      AppFeature.stock,
    },
    MerchantRole.comptable: {
      AppFeature.invoicing,
      AppFeature.customers,
      AppFeature.credits,
      AppFeature.financialReports,
    },
    MerchantRole.commercial: {
      AppFeature.pointOfSale,
      AppFeature.voiceSale,
      AppFeature.invoicing,
      AppFeature.orderLinks,
      AppFeature.customers,
    },
    // Équipe plateforme : oversight administratif, jamais le financier sensible.
    MerchantRole.superAdmin: {
      AppFeature.storeManagement,
      AppFeature.subscriptionManagement,
    },
  };

  /// `true` ssi [role] autorise [feature] (R7.5, R18.3).
  static bool isAllowed(MerchantRole role, AppFeature feature) =>
      _allowedFeatures[role]?.contains(feature) ?? false;

  /// `true` ssi [role] n'autorise pas [feature] (fonction masquée/désactivée).
  static bool isDenied(MerchantRole role, AppFeature feature) =>
      !isAllowed(role, feature);

  /// Évalue la visibilité de [feature] pour [role].
  static FeatureVisibility evaluate(MerchantRole role, AppFeature feature) =>
      FeatureVisibility(
        role: role,
        feature: feature,
        allowed: isAllowed(role, feature),
      );

  /// Évalue la visibilité de [feature] pour un Role éventuellement absent.
  ///
  /// Une session sans Role résolu (`null`, ex. JWT illisible) n'autorise aucune
  /// fonction sensible : la fonction est alors masquée/désactivée.
  static bool isAllowedOrDenied(MerchantRole? role, AppFeature feature) =>
      role != null && isAllowed(role, feature);

  /// Sous-ensemble de [features] visibles et actives pour [role].
  ///
  /// Par défaut, évalue l'ensemble [AppFeature.values]. L'ordre est préservé.
  static List<AppFeature> visibleFeatures(
    MerchantRole role, {
    Iterable<AppFeature> features = AppFeature.values,
  }) =>
      features.where((feature) => isAllowed(role, feature)).toList(
            growable: false,
          );

  /// État de visibilité de chaque fonction de [features] pour [role].
  static List<FeatureVisibility> evaluateAll(
    MerchantRole role, {
    Iterable<AppFeature> features = AppFeature.values,
  }) =>
      features
          .map((feature) => evaluate(role, feature))
          .toList(growable: false);
}
