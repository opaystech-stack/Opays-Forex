import 'package:flutter/material.dart';

import '../../intelligence/presentation/rag_query_screen.dart';
import '../../intelligence/presentation/stock_feed_screen.dart';
import '../domain/dashboard_layout.dart';

/// Routes nommées cibles des actions du `Tableau_Bord_Adaptatif` et du
/// `Menu_Plus`.
///
/// La couche présentation du dashboard se contente de **router** vers ces noms ;
/// le câblage effectif des routes dans `main.dart` est consolidé par la tâche
/// 15.1. Les routes déjà livrées par les specs existantes sont réutilisées
/// telles quelles (aucune redéfinition d'écran) :
///  - [voiceSale] → écran de vente vocale `mobile-voice-first-ui` ;
///  - [stockFeedOcr] → parcours OCR d'alimentation du stock
///    d'`intelligent-stock-rag-ocr` (réutilisé sans le redéfinir, R7.3) ;
///  - [assistant] → assistant RAG d'`intelligent-stock-rag-ocr` ;
///  - [credits], [invoices], [multiStore], [subscription], [country] →
///    écrans de `mobile-merchant-suite`.
///
/// Les routes non encore livrées (consultation/mouvements de stock, rapports,
/// validation de dépenses, bénéfice consolidé, configuration, mentions
/// légales) sont déclarées ici en tant que **noms stables** ; elles sont
/// branchées au fil de l'implémentation des écrans correspondants.
abstract final class DashboardRoutes {
  /// Écran d'accueil adaptatif lui-même.
  static const String dashboard = '/dashboard';

  /// Saisie d'une Depense (vocal / OCR / formulaire) — cible de
  /// « Dépense petite caisse » (R6.4).
  static const String expenseEntry = '/expenses';

  /// Vente (expérience vocale `mobile-voice-first-ui`).
  static const String voiceSale = '/voice-first';

  /// Consultation du stock (lecture seule).
  static const String stockConsult = '/stock';

  /// Mouvements de stock.
  static const String stockMovements = '/stock/mouvements';

  /// Alertes de stock.
  static const String stockAlerts = '/stock/alertes';

  /// Transferts de stock entre Boutiques.
  static const String stockTransfers = '/stock/transferts';

  /// Rapports de ventes.
  static const String salesReports = '/rapports/ventes';

  /// Validation des Depense (Comptable).
  static const String expenseValidation = '/depenses/validation';

  /// Bénéfice net consolidé (Proprietaire).
  static const String consolidatedProfit = '/rapports/consolide';

  /// Crédits clients et remboursements (`mobile-merchant-suite`).
  static const String credits = '/credits';

  /// Historique des factures (`mobile-merchant-suite`).
  static const String invoices = '/invoices';

  /// Gestion multi-boutiques / Espace_Admin (`mobile-merchant-suite`).
  static const String multiStore = '/admin';

  /// Gestion des Abonnement (`mobile-merchant-suite`).
  static const String subscription = '/subscription';

  /// Pays & préférences (`mobile-merchant-suite`).
  static const String country = '/country';

  /// Configuration de l'application.
  static const String configuration = '/configuration';

  /// Mentions légales.
  static const String legalNotice = '/mentions-legales';

  /// Assistant intelligent (RAG vectoriel + structuré).
  static const String assistant = RagQueryScreen.routeName;

  /// Parcours OCR d'alimentation du stock (réutilisé d'`intelligent-stock-rag-ocr`,
  /// R7.3) — **non redéfini** ici.
  static const String stockFeedOcr = StockFeedScreen.routeName;
}

/// Description de présentation d'une action : icône et route de navigation.
@immutable
class DashboardActionPresentation {
  /// Crée une description de présentation.
  const DashboardActionPresentation({
    required this.icon,
    required this.route,
    this.isMic = false,
  });

  /// Icône représentative de l'action.
  final IconData icon;

  /// Route nommée vers laquelle naviguer à l'activation de l'action.
  final String route;

  /// `true` ssi l'action doit être rendue comme un `Bouton_Micro` géant
  /// (≥ 96 dp) plutôt qu'une tuile (≥ 48 dp). Réservé à l'action « Vendre »
  /// du Caissier/Commercial (R6.3).
  final bool isMic;
}

/// Résout la présentation (icône + route) d'une [DashboardActionId].
///
/// Fonction **totale** : définie pour chaque identifiant d'action, afin que le
/// rendu du dashboard reste déterministe quel que soit le Role.
DashboardActionPresentation presentationFor(DashboardActionId id) {
  switch (id) {
    // --- Caissier / Commercial (R6) ---
    case DashboardActionId.vendre:
      return const DashboardActionPresentation(
        icon: Icons.mic_rounded,
        route: DashboardRoutes.voiceSale,
        isMic: true,
      );
    case DashboardActionId.depensePetiteCaisse:
      return const DashboardActionPresentation(
        icon: Icons.payments_rounded,
        route: DashboardRoutes.expenseEntry,
      );
    case DashboardActionId.consulterStock:
      return const DashboardActionPresentation(
        icon: Icons.inventory_2_rounded,
        route: DashboardRoutes.stockConsult,
      );
    case DashboardActionId.parlerAssistant:
      return const DashboardActionPresentation(
        icon: Icons.assistant_rounded,
        route: DashboardRoutes.assistant,
      );

    // --- Magasinier (R7) ---
    case DashboardActionId.alimentationStockOcr:
      return const DashboardActionPresentation(
        icon: Icons.document_scanner_rounded,
        route: DashboardRoutes.stockFeedOcr,
      );
    case DashboardActionId.mouvementsStock:
      return const DashboardActionPresentation(
        icon: Icons.swap_horiz_rounded,
        route: DashboardRoutes.stockMovements,
      );
    case DashboardActionId.alertesStock:
      return const DashboardActionPresentation(
        icon: Icons.warning_amber_rounded,
        route: DashboardRoutes.stockAlerts,
      );
    case DashboardActionId.transfertsBoutiques:
      return const DashboardActionPresentation(
        icon: Icons.local_shipping_rounded,
        route: DashboardRoutes.stockTransfers,
      );

    // --- Comptable (R8) ---
    case DashboardActionId.rapportsVentes:
      return const DashboardActionPresentation(
        icon: Icons.bar_chart_rounded,
        route: DashboardRoutes.salesReports,
      );
    case DashboardActionId.validationDepenses:
      return const DashboardActionPresentation(
        icon: Icons.fact_check_rounded,
        route: DashboardRoutes.expenseValidation,
      );
    case DashboardActionId.creditsClients:
      return const DashboardActionPresentation(
        icon: Icons.account_balance_wallet_rounded,
        route: DashboardRoutes.credits,
      );
    case DashboardActionId.remboursements:
      return const DashboardActionPresentation(
        icon: Icons.undo_rounded,
        route: DashboardRoutes.credits,
      );
    case DashboardActionId.historiqueFactures:
      return const DashboardActionPresentation(
        icon: Icons.receipt_long_rounded,
        route: DashboardRoutes.invoices,
      );
    case DashboardActionId.ragStructurel:
      return const DashboardActionPresentation(
        icon: Icons.assistant_rounded,
        route: DashboardRoutes.assistant,
      );

    // --- Proprietaire / Super Admin (R9) ---
    case DashboardActionId.gestionMultiBoutiques:
      return const DashboardActionPresentation(
        icon: Icons.store_mall_directory_rounded,
        route: DashboardRoutes.multiStore,
      );
    case DashboardActionId.beneficeNetConsolide:
      return const DashboardActionPresentation(
        icon: Icons.trending_up_rounded,
        route: DashboardRoutes.consolidatedProfit,
      );
    case DashboardActionId.gestionAbonnements:
      return const DashboardActionPresentation(
        icon: Icons.card_membership_rounded,
        route: DashboardRoutes.subscription,
      );
    case DashboardActionId.assistantTransversal:
      return const DashboardActionPresentation(
        icon: Icons.assistant_rounded,
        route: DashboardRoutes.assistant,
      );

    // --- Menu_Plus (R10.1) ---
    case DashboardActionId.configuration:
      return const DashboardActionPresentation(
        icon: Icons.settings_rounded,
        route: DashboardRoutes.configuration,
      );
    case DashboardActionId.abonnement:
      return const DashboardActionPresentation(
        icon: Icons.card_membership_rounded,
        route: DashboardRoutes.subscription,
      );
    case DashboardActionId.pays:
      return const DashboardActionPresentation(
        icon: Icons.public_rounded,
        route: DashboardRoutes.country,
      );
    case DashboardActionId.mentionsLegales:
      return const DashboardActionPresentation(
        icon: Icons.gavel_rounded,
        route: DashboardRoutes.legalNotice,
      );
  }
}

/// Clé de widget stable d'une tuile/entrée d'action (tests widget, tâche 10.6).
Key dashboardActionKey(DashboardActionId id) =>
    Key('dashboard_action_${id.name}');

/// Clé de widget stable d'une entrée du `Menu_Plus`.
Key plusMenuEntryKey(DashboardActionId id) => Key('plus_menu_${id.name}');
