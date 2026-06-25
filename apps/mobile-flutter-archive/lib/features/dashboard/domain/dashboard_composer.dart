/// DashboardComposer — composition du `Tableau_Bord_Adaptatif` (domain **pur**).
///
/// `compose(role, scope, subscription)` est une fonction **totale et
/// déterministe** (Property 12) : pour tout [MerchantRole], toute [TenantScope]
/// et toute [SubscriptionView], elle renvoie un [DashboardLayout] unique et
/// stable, sans I/O, sans dépendance Flutter.
///
/// Règles (R6–R10) :
///  - **Caissier / Commercial** (R6) : exactement 4 actions principales
///    (Vendre, Dépense petite caisse, Consulter stock, Assistant), **sans**
///    graphique financier global (R6.2).
///  - **Magasinier** (R7) : actions logistiques (alimentation OCR, mouvements,
///    alertes, transferts), **sans** vente ni Depense (R7.2).
///  - **Comptable** (R8) : rapports, validation des Depense, crédits,
///    remboursements, factures, RAG_Structurel ; **sans** Bouton_Micro de vente
///    comme action principale (R8.2).
///  - **Proprietaire / Super Admin** (R9) : dashboard complet (multi-boutiques,
///    bénéfice net consolidé, abonnements, assistant transversal).
///  - **Gestionnaire** : non spécifié par les exigences ; reçoit, par défaut,
///    l'archétype complet (rôle de management), `RbacGate` retirant les fonctions
///    d'administration qu'il n'a pas. Décision documentée pour garantir la
///    totalité de `compose`.
///
/// Filtrage transversal :
///  - **RBAC** (`RbacGate`) : une action n'est conservée que si son
///    [DashboardAction.feature] est `null` (accessible à tous) ou autorisé pour
///    le Role (R10.3, Property 12). Les actions interdites sont **retirées**.
///  - **Abonnement** : une action dont la clé [DashboardAction.gatedBy] est
///    verrouillée dans l'Abonnement courant est **conservée mais marquée
///    `locked`** (invite de mise à niveau, R10.5). Aucune logique de gating
///    n'est dupliquée : on lit `SubscriptionView.isLocked`.
///
/// Les fonctions secondaires (configuration, abonnement, pays, mentions légales)
/// sont systématiquement placées dans le `Menu_Plus` (R10.1), elles-mêmes
/// filtrées par RBAC.
library;

import '../../../core/auth/rbac_gate.dart';
import '../../../core/data/tenant_scope.dart';
import '../../intelligence/application/feature_gating_controller.dart'
    show kFeatureAiAssistant;
import '../../intelligence/domain/subscription_view.dart';
import 'dashboard_layout.dart';

/// Clé de fonctionnalité d'Abonnement du multi-boutiques (miroir du catalogue
/// Backend `mobile-merchant-suite` — cf. `kAllFeatureKeys`).
const String _kFeatureMultiStore = 'multi_store';

/// Compose le `Tableau_Bord_Adaptatif` et le `Menu_Plus` selon le Role et le
/// plan (domain pur).
class DashboardComposer {
  /// Crée un compositeur (sans état).
  const DashboardComposer();

  /// Produit le [DashboardLayout] pour [role], la portée [scope] et
  /// l'Abonnement [subscription].
  ///
  /// Fonction **totale** (définie pour les 7 rôles) et **déterministe**.
  DashboardLayout compose({
    required MerchantRole role,
    required TenantScope scope,
    required SubscriptionView subscription,
  }) {
    final primaries = _rawPrimaryActions(role);
    final secondaries = _rawPlusMenuActions();

    return DashboardLayout(
      primaryActions: _applyGates(role, primaries, subscription),
      plusMenu: _applyGates(role, secondaries, subscription),
    );
  }

  /// Actions principales **brutes** (avant filtrage) propres au Role.
  List<DashboardAction> _rawPrimaryActions(MerchantRole role) {
    switch (role) {
      case MerchantRole.caissier:
      case MerchantRole.commercial:
        return _cashierLayout;
      case MerchantRole.magasinier:
        return _warehouseLayout;
      case MerchantRole.comptable:
        return _accountantLayout;
      case MerchantRole.proprietaire:
      case MerchantRole.superAdmin:
      case MerchantRole.gestionnaire:
        return _ownerLayout;
    }
  }

  /// Applique le filtrage RBAC (retrait) puis le verrouillage par Abonnement
  /// (marquage `locked`) à une liste d'actions, en préservant l'ordre.
  List<DashboardAction> _applyGates(
    MerchantRole role,
    List<DashboardAction> actions,
    SubscriptionView subscription,
  ) {
    final result = <DashboardAction>[];
    for (final action in actions) {
      // RBAC : retirer si le Role n'autorise pas la fonction (R10.3).
      final feature = action.feature;
      if (feature != null && !RbacGate.isAllowed(role, feature)) {
        continue;
      }
      // Abonnement : marquer verrouillée si hors plan (R10.5), sans la retirer.
      final gatedBy = action.gatedBy;
      final locked = gatedBy != null && subscription.isLocked(gatedBy);
      result.add(action.copyWith(locked: locked));
    }
    return List<DashboardAction>.unmodifiable(result);
  }

  // --- Layouts bruts par archétype (ordre = ordre d'affichage) ---

  /// Caissier / Commercial — 4 actions, sans graphique financier global (R6).
  static const List<DashboardAction> _cashierLayout = [
    DashboardAction(
      id: DashboardActionId.vendre,
      feature: AppFeature.pointOfSale,
    ),
    DashboardAction(
      id: DashboardActionId.depensePetiteCaisse,
      // Pas de fonction RBAC dédiée aux Depense : accessible au Caissier/Commercial.
    ),
    DashboardAction(
      id: DashboardActionId.consulterStock,
      // Consultation en lecture seule : accessible à tout Role authentifié.
    ),
    DashboardAction(
      id: DashboardActionId.parlerAssistant,
      gatedBy: kFeatureAiAssistant,
    ),
  ];

  /// Magasinier — logistique, sans vente ni Depense (R7).
  static const List<DashboardAction> _warehouseLayout = [
    DashboardAction(
      id: DashboardActionId.alimentationStockOcr,
      feature: AppFeature.stock,
    ),
    DashboardAction(
      id: DashboardActionId.mouvementsStock,
      feature: AppFeature.stock,
    ),
    DashboardAction(
      id: DashboardActionId.alertesStock,
      feature: AppFeature.stock,
    ),
    DashboardAction(
      id: DashboardActionId.transfertsBoutiques,
      feature: AppFeature.stock,
    ),
  ];

  /// Comptable — rapports/validation/crédits/factures/RAG, sans micro de vente
  /// principal (R8).
  static const List<DashboardAction> _accountantLayout = [
    DashboardAction(
      id: DashboardActionId.rapportsVentes,
      feature: AppFeature.financialReports,
    ),
    DashboardAction(
      id: DashboardActionId.validationDepenses,
      feature: AppFeature.financialReports,
    ),
    DashboardAction(
      id: DashboardActionId.creditsClients,
      feature: AppFeature.credits,
    ),
    DashboardAction(
      id: DashboardActionId.remboursements,
      feature: AppFeature.credits,
    ),
    DashboardAction(
      id: DashboardActionId.historiqueFactures,
      feature: AppFeature.invoicing,
    ),
    DashboardAction(
      id: DashboardActionId.ragStructurel,
      gatedBy: kFeatureAiAssistant,
    ),
  ];

  /// Proprietaire / Super Admin / Gestionnaire — dashboard complet (R9).
  ///
  /// Pour le Super Admin, `RbacGate` retire automatiquement le bénéfice net
  /// consolidé (donnée financière sensible, non autorisée à l'équipe
  /// plateforme) ; pour le Gestionnaire, il retire les fonctions
  /// d'administration (multi-boutiques, abonnements) qu'il n'a pas.
  static const List<DashboardAction> _ownerLayout = [
    DashboardAction(
      id: DashboardActionId.gestionMultiBoutiques,
      feature: AppFeature.storeManagement,
      gatedBy: _kFeatureMultiStore,
    ),
    DashboardAction(
      id: DashboardActionId.beneficeNetConsolide,
      feature: AppFeature.financialReports,
    ),
    DashboardAction(
      id: DashboardActionId.gestionAbonnements,
      feature: AppFeature.subscriptionManagement,
    ),
    DashboardAction(
      id: DashboardActionId.assistantTransversal,
      gatedBy: kFeatureAiAssistant,
    ),
  ];

  /// Fonctions secondaires du `Menu_Plus`, communes à tous les Role (R10.1).
  ///
  /// `abonnement` est gardé par RBAC (`subscriptionManagement`) ; les autres
  /// entrées sont accessibles à tout Role authentifié.
  static const List<DashboardAction> _plusMenuActions = [
    DashboardAction(id: DashboardActionId.configuration),
    DashboardAction(
      id: DashboardActionId.abonnement,
      feature: AppFeature.subscriptionManagement,
    ),
    DashboardAction(id: DashboardActionId.pays),
    DashboardAction(id: DashboardActionId.mentionsLegales),
  ];

  /// Actions secondaires **brutes** du `Menu_Plus`.
  List<DashboardAction> _rawPlusMenuActions() => _plusMenuActions;
}
