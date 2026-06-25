/// Modèles du Tableau_Bord_Adaptatif — domain **pur**.
///
/// Décrit la composition d'un tableau de bord par Role (R6–R9) : la liste
/// ordonnée des **actions principales** et la liste des **fonctions secondaires**
/// reléguées dans le `Menu_Plus` (R10.1). Aucun de ces types ne dépend de
/// Flutter, du réseau ou de la BDD : ils sont produits par le
/// `DashboardComposer` (fonction totale et déterministe) et consommés par la
/// couche présentation.
///
/// Réutilisation : l'autorisation par Role s'appuie sur `RbacGate`/`AppFeature`
/// (`lib/core/auth/rbac_gate.dart`) et le verrouillage par Abonnement sur les
/// clés de fonctionnalité (`SubscriptionView.lockedFeatures`). Aucune logique
/// RBAC ni de gating n'est dupliquée ici.
library;

import 'package:flutter/foundation.dart' show immutable, listEquals;

import '../../../core/auth/rbac_gate.dart' show AppFeature;

/// Identifiant stable d'une action de tableau de bord (principale ou secondaire).
///
/// L'`label` est le libellé **français** affichable ; l'identifiant technique
/// (`name`) sert à la navigation et aux tests, indépendamment de la locale.
enum DashboardActionId {
  // --- Actions principales : Caissier / Commercial (R6.1) ---
  /// Enregistrer une vente.
  vendre('Vendre'),

  /// Enregistrer une dépense de petite caisse (R6.4).
  depensePetiteCaisse('Enregistrer une dépense petite caisse'),

  /// Consulter le stock (lecture seule).
  consulterStock('Consulter stock'),

  /// Poser une question à l'assistant.
  parlerAssistant("Parler à l'Assistant"),

  // --- Actions principales : Magasinier (R7.1) ---
  /// Alimentation du stock par OCR (photo ou facture) — parcours réutilisé
  /// d'`intelligent-stock-rag-ocr` (R7.3).
  alimentationStockOcr('Alimenter le stock (photo/facture)'),

  /// Mouvements de stock.
  mouvementsStock('Mouvements de stock'),

  /// Alertes de stock.
  alertesStock('Alertes de stock'),

  /// Transferts de stock entre Boutiques.
  transfertsBoutiques('Transferts entre boutiques'),

  // --- Actions principales : Comptable (R8.1) ---
  /// Rapports de ventes.
  rapportsVentes('Rapports de ventes'),

  /// Validation des Depense sur plusieurs Boutiques.
  validationDepenses('Validation des dépenses'),

  /// Crédits clients.
  creditsClients('Crédits clients'),

  /// Remboursements.
  remboursements('Remboursements'),

  /// Historique des factures.
  historiqueFactures('Historique des factures'),

  /// Accès au RAG_Structurel (assistant centré rapports).
  ragStructurel('Assistant (rapports)'),

  // --- Actions principales : Proprietaire / Super Admin (R9.1) ---
  /// Gestion multi-boutiques.
  gestionMultiBoutiques('Gestion multi-boutiques'),

  /// Bénéfice net consolidé (Ventes − Dépenses).
  beneficeNetConsolide('Bénéfice net consolidé'),

  /// Gestion des Abonnement.
  gestionAbonnements('Gestion des abonnements'),

  /// Assistant transversal (toutes Boutiques).
  assistantTransversal('Assistant transversal'),

  // --- Fonctions secondaires : Menu_Plus (R10.1) ---
  /// Configuration de l'application.
  configuration('Configuration'),

  /// Abonnement.
  abonnement('Abonnement'),

  /// Pays.
  pays('Pays'),

  /// Mentions légales.
  mentionsLegales('Mentions légales');

  const DashboardActionId(this.label);

  /// Libellé français affichable de l'action.
  final String label;
}

/// Action composant un `Tableau_Bord_Adaptatif` ou le `Menu_Plus`.
///
/// Immuable et comparable par valeur (déterminisme du `DashboardComposer`).
/// - [feature] : fonction RBAC associée pour le filtrage par `RbacGate`. `null`
///   signifie « accessible à tout Role authentifié » (cf. RbacGate : les
///   fonctions non listées dans `AppFeature` sont accessibles à tous).
/// - [gatedBy] : clé de fonctionnalité d'Abonnement (miroir du catalogue
///   Backend, ex. `ai_assistant`, `multi_store`). `null` ⇒ incluse dans tous
///   les plans.
/// - [locked] : `true` ⇒ fonction hors Abonnement courant, à présenter
///   verrouillée avec invite de mise à niveau (R10.5).
@immutable
class DashboardAction {
  /// Construit une action de tableau de bord.
  const DashboardAction({
    required this.id,
    this.feature,
    this.gatedBy,
    this.locked = false,
  });

  /// Identifiant stable de l'action.
  final DashboardActionId id;

  /// Fonction RBAC associée (pour `RbacGate`), ou `null` si accessible à tous.
  final AppFeature? feature;

  /// Clé de fonctionnalité d'Abonnement, ou `null` si incluse dans tous les plans.
  final String? gatedBy;

  /// `true` ssi la fonction n'est pas incluse dans l'Abonnement courant (R10.5).
  final bool locked;

  /// Libellé français affichable (dérivé de [id]).
  String get label => id.label;

  /// Copie l'action en surchargeant l'état de verrouillage.
  DashboardAction copyWith({bool? locked}) => DashboardAction(
        id: id,
        feature: feature,
        gatedBy: gatedBy,
        locked: locked ?? this.locked,
      );

  @override
  bool operator ==(Object other) =>
      other is DashboardAction &&
      other.id == id &&
      other.feature == feature &&
      other.gatedBy == gatedBy &&
      other.locked == locked;

  @override
  int get hashCode => Object.hash(id, feature, gatedBy, locked);

  @override
  String toString() => 'DashboardAction(id: ${id.name}, feature: $feature, '
      'gatedBy: $gatedBy, locked: $locked)';
}

/// Composition immuable d'un `Tableau_Bord_Adaptatif`.
///
/// [primaryActions] est la liste **ordonnée** des actions principales propres au
/// Role ; [plusMenu] regroupe les fonctions secondaires (configuration,
/// abonnement, pays, mentions légales — R10.1). Comparable par valeur.
@immutable
class DashboardLayout {
  /// Construit un layout à partir de ses actions principales et secondaires.
  const DashboardLayout({
    required this.primaryActions,
    required this.plusMenu,
  });

  /// Actions principales ordonnées du tableau de bord.
  final List<DashboardAction> primaryActions;

  /// Fonctions secondaires reléguées dans le `Menu_Plus` (R10.1).
  final List<DashboardAction> plusMenu;

  /// `true` ssi l'action [id] figure parmi les actions principales.
  bool hasPrimary(DashboardActionId id) =>
      primaryActions.any((action) => action.id == id);

  /// `true` ssi l'action [id] figure dans le `Menu_Plus`.
  bool hasPlus(DashboardActionId id) =>
      plusMenu.any((action) => action.id == id);

  @override
  bool operator ==(Object other) =>
      other is DashboardLayout &&
      listEquals(other.primaryActions, primaryActions) &&
      listEquals(other.plusMenu, plusMenu);

  @override
  int get hashCode => Object.hash(
        Object.hashAll(primaryActions),
        Object.hashAll(plusMenu),
      );

  @override
  String toString() =>
      'DashboardLayout(primaryActions: $primaryActions, plusMenu: $plusMenu)';
}
