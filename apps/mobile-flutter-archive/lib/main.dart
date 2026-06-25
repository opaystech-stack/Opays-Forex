import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/auth/rbac_gate.dart';
import 'core/db/database_bootstrap.dart';
import 'core/localization/app_localization.dart';
import 'core/providers.dart';
import 'core/theme/app_theme.dart';
import 'core/theme/voice_first_theme.dart';
import 'core/widgets/app_card.dart';
import 'core/widgets/pressable.dart';
import 'core/widgets/sync_status_badge.dart';
import 'features/admin/presentation/admin_screen.dart';
import 'features/admin/stores/application/store_selector_controller.dart';
import 'features/auth/presentation/login_screen.dart';
import 'features/auth/presentation/register_screen.dart';
import 'features/auth/presentation/session_gate.dart';
import 'features/credits/presentation/credits_screen.dart';
import 'features/customers/presentation/customers_screen.dart';
import 'features/financing/presentation/financing_screen.dart';
import 'features/insurance/presentation/insurance_lock_view.dart';
import 'features/intelligence/application/feature_gating_controller.dart';
import 'features/intelligence/domain/brouillon_alimentation.dart';
import 'features/intelligence/intelligence_bootstrap.dart';
import 'features/intelligence/presentation/feature_gate.dart';
import 'features/intelligence/presentation/knowledge_base_space_screen.dart';
import 'features/intelligence/presentation/onboarding_questionnaire_screen.dart';
import 'features/intelligence/presentation/rag_query_screen.dart';
import 'features/intelligence/presentation/stock_feed_review_screen.dart';
import 'features/intelligence/presentation/stock_feed_screen.dart';
import 'features/invoices/presentation/invoices_screen.dart';
import 'features/order_links/presentation/order_links_screen.dart';
import 'features/pos/presentation/pos_screen.dart';
import 'features/profile/presentation/country_screen.dart';
import 'features/subscription/presentation/subscription_screen.dart';
import 'features/voice_sale/presentation/voice_first_home_screen.dart';
import 'features/voice_sale/presentation/voice_home_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Bootstrap offline-first : ouvre la base locale **chiffrée (SQLCipher)** et
  // l'injecte via `appDatabaseProvider`. Sur le web (pas de bibliothèque
  // SQLCipher native), on ne fournit pas d'override : les fonctions adossées au
  // Stockage_Local restent côté natif (Android prioritaire). En cas d'échec
  // d'ouverture, l'application démarre tout de même (les écrans purement réseau
  // ou UI restent accessibles).
  final overrides = <Override>[
    // Amorçage de la couche intelligence : liaisons sûres et non bloquantes des
    // seams matériels (sélecteur de facture, File_Sync d'extractions OCR) afin
    // que le chemin nominal ne lève jamais (tâche 11.1).
    ...intelligenceBootstrapOverrides(),
  ];
  if (!kIsWeb) {
    try {
      final database = await openEncryptedAppDatabase();
      overrides.add(appDatabaseProvider.overrideWithValue(database));
    } catch (_) {
      // Ouverture impossible (plugin indisponible) : démarrage sans override ;
      // l'accès au Stockage_Local lèvera une erreur explicite si sollicité.
    }
  }

  runApp(ProviderScope(overrides: overrides, child: const OpaysBizApp()));
}

class OpaysBizApp extends StatelessWidget {
  const OpaysBizApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'OpaysBiz',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      // R19.7 : français forcé quel que soit le réglage de l'appareil, sans
      // sélecteur de langue (mono-langue au MVP).
      locale: AppLocalization.locale,
      supportedLocales: AppLocalization.supportedLocales,
      localizationsDelegates: AppLocalization.localizationsDelegates,
      localeResolutionCallback: AppLocalization.localeResolutionCallback,
      routes: buildAppRoutes(),
      onGenerateRoute: generateAppRoute,
      // R2.4 : reprise de session au démarrage. La SessionGate ouvre l'écran
      // principal si des jetons valides existent déjà, sinon l'écran de
      // connexion — sans redemander les identifiants.
      home: const SessionGate(authenticatedChild: HomeScreen()),
    );
  }
}

/// Table de routes nommées (sans arguments) de l'App_Mobile.
///
/// Extraite pour être câblée par `OpaysBizApp` et vérifiable en test (tâche 11.1).
/// Les routes nécessitant des arguments typés (révision OCR) sont résolues par
/// [generateAppRoute].
Map<String, WidgetBuilder> buildAppRoutes() => <String, WidgetBuilder>{
      '/login': (_) => const LoginScreen(),
      '/register': (_) => const RegisterScreen(),
      '/home': (_) => const HomeScreen(),
      '/pos': (_) => const PosScreen(),
      '/voice': (_) => const VoiceHomeScreen(),
      // Ecran_Accueil **voice-first** (spec mobile-voice-first-ui) — additif,
      // distinct de '/voice' (suite marchand). Enveloppé dans le Theme_App teal
      // (VoiceFirstTheme) afin que la charte teal s'applique aux seules surfaces
      // voice-first (R8.3), sans altérer le thème navy global. Les providers
      // voiceFirst* sont globaux et atteignables via la ProviderScope racine.
      // Aucune dépendance réseau dans ce flux (offline-first) ; les tokens
      // restent accessibles exclusivement via secureTokenStoreProvider (R9.1/9.2).
      '/voice-first': (_) => Theme(
            data: VoiceFirstTheme.light,
            child: const VoiceFirstHomeScreen(),
          ),
      '/customers': (_) => const CustomersScreen(),
      '/credits': (_) => const CreditsScreen(),
      '/invoices': (_) => const InvoicesScreen(),
      '/order-links': (_) => const OrderLinksScreen(),
      '/admin': (_) => const AdminScreen(),
      '/financing': (_) => const FinancingScreen(),
      '/insurance': (_) => const InsuranceLockView(),
      '/country': (_) => const CountryScreen(),
      '/subscription': (_) => const SubscriptionScreen(),
      // --- Couche intelligence (RAG, OCR, onboarding documentaire) -----------
      // Écran d'alimentation du stock par OCR (R10.1). En cas de succès, il
      // navigue vers l'écran de révision via [generateAppRoute] (arguments :
      // BrouillonAlimentation).
      StockFeedScreen.routeName: (_) => const StockFeedScreen(),
      // Écran de requête IA (RAG vectoriel + structuré) — Bouton_Micro ≥ 96 dp
      // (R3.5, R17.3). La charte teal est appliquée par l'écran lui-même.
      RagQueryScreen.routeName: (_) => const RagQueryScreen(),
      // Onboarding documentaire (questionnaire + logo + documents → RAG, R12).
      // Sert aussi de point d'entrée d'import documentaire (réservé au Patron).
      kOnboardingQuestionnaireRoute: (context) => OnboardingQuestionnaireScreen(
            onCompleted: () => Navigator.of(context).maybePop(),
          ),

      // Espace_Base_Connaissances optionnel et différé, réservé au Propriétaire
      // (R14) : réutilise le parcours d'import documentaire ci-dessus et garde
      // l'assistant utilisable via le RAG_Structurel sans logo ni document.
      kKnowledgeBaseSpaceRoute: (_) => const KnowledgeBaseSpaceScreen(),
    };

/// Résolution des routes nécessitant des arguments typés (tâche 11.1).
///
/// L'écran de révision OCR exige un [BrouillonAlimentation] (issu de l'écran
/// d'alimentation) ; on le résout depuis `settings.arguments`. Un argument
/// absent/invalide retombe sur l'écran d'alimentation plutôt que de planter.
/// Retourne `null` pour toute autre route (déléguée à [buildAppRoutes]).
Route<dynamic>? generateAppRoute(RouteSettings settings) {
  if (settings.name == StockFeedScreen.reviewRouteName) {
    final args = settings.arguments;
    if (args is BrouillonAlimentation) {
      return MaterialPageRoute<void>(
        settings: settings,
        builder: (_) => StockFeedReviewScreen(draft: args),
      );
    }
    // Argument manquant/invalide : repli non bloquant vers l'alimentation.
    return MaterialPageRoute<void>(
      settings: const RouteSettings(name: StockFeedScreen.routeName),
      builder: (_) => const StockFeedScreen(),
    );
  }
  return null;
}

/// Écran principal (hub) — porte d'entrée vers toutes les fonctionnalités.
///
/// Câble auth/onboarding → home, l'en-tête de Boutique_Active et l'indicateur de
/// synchronisation non bloquant (R6.4, R17.3), et applique la visibilité RBAC
/// (R18.3) sur chaque fonction navigable. À l'ouverture, charge les Boutiques du
/// Tenant depuis le Stockage_Local afin d'initialiser la Boutique_Active.
class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  @override
  void initState() {
    super.initState();
    // Initialise le Selecteur_Boutiques (Boutique_Active) après authentification.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(storeSelectorControllerProvider.notifier).load();
    });
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final role = ref.watch(currentRoleProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('OpaysBiz'),
        actions: const [
          Padding(
            padding: EdgeInsets.only(right: AppSpacing.md),
            child: Center(child: SyncStatusBadge()),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          const _ActiveStoreHeader(),
          const SizedBox(height: AppSpacing.md),
          Text('Votre commerce, simplement.', style: text.titleLarge),
          const SizedBox(height: AppSpacing.xs),
          Text('Parlez. Vendez. Gérez.', style: text.bodyMedium),
          const SizedBox(height: AppSpacing.lg),
          if (RbacGate.isAllowedOrDenied(role, AppFeature.voiceSale)) ...[
            const _FeaturedVoiceCard(),
            const SizedBox(height: AppSpacing.lg),
          ],
          ..._featureTiles(role),
          const _IntelligenceSection(),
        ],
      ),
    );
  }

  List<Widget> _featureTiles(MerchantRole? role) {
    final tiles = <_NavSpec>[
      const _NavSpec(
        icon: Icons.point_of_sale_rounded,
        title: 'Caisse',
        subtitle: 'Vente rapide (offline-first)',
        route: '/pos',
        feature: AppFeature.pointOfSale,
      ),
      const _NavSpec(
        icon: Icons.record_voice_over_rounded,
        title: 'Vente vocale (nouvelle expérience)',
        subtitle: 'Parler pour vendre — écran épuré',
        route: '/voice-first',
        feature: AppFeature.voiceSale,
      ),
      const _NavSpec(
        icon: Icons.people_rounded,
        title: 'Clients',
        subtitle: 'Annuaire & WhatsApp',
        route: '/customers',
        feature: AppFeature.customers,
      ),
      const _NavSpec(
        icon: Icons.account_balance_wallet_rounded,
        title: 'Crédits',
        subtitle: 'Prêts clients & remboursements',
        route: '/credits',
        feature: AppFeature.credits,
      ),
      const _NavSpec(
        icon: Icons.receipt_long_rounded,
        title: 'Factures',
        subtitle: 'Facture PDF & partage WhatsApp',
        route: '/invoices',
        feature: AppFeature.invoicing,
      ),
      const _NavSpec(
        icon: Icons.link_rounded,
        title: 'Liens de commande',
        subtitle: 'Vendre via WhatsApp en un lien',
        route: '/order-links',
        feature: AppFeature.orderLinks,
      ),
      _NavSpec(
        icon: Icons.admin_panel_settings_rounded,
        title: 'Administration',
        subtitle: 'Boutiques, employés, abonnement',
        route: '/admin',
        visible: _canSeeAdmin(role),
      ),
      const _NavSpec(
        icon: Icons.savings_rounded,
        title: 'Financement',
        subtitle: 'Score IA + demande de micro-crédit',
        route: '/financing',
      ),
      const _NavSpec(
        icon: Icons.shield_rounded,
        title: 'Assurance',
        subtitle: 'Bientôt disponible — verrouillé (réglementation)',
        route: '/insurance',
        feature: AppFeature.insuranceModule,
      ),
      const _NavSpec(
        icon: Icons.public_rounded,
        title: 'Pays & préférences',
        subtitle: 'Pays / langue / devise',
        route: '/country',
      ),
    ];

    final widgets = <Widget>[];
    for (final spec in tiles) {
      final allowed = spec.visible ??
          (spec.feature == null ||
              RbacGate.isAllowedOrDenied(role, spec.feature!));
      if (!allowed) continue;
      if (widgets.isNotEmpty) {
        widgets.add(const SizedBox(height: AppSpacing.md));
      }
      widgets.add(
        _NavTile(
          icon: spec.icon,
          title: spec.title,
          subtitle: spec.subtitle,
          route: spec.route,
        ),
      );
    }
    return widgets;
  }

  /// L'Espace_Admin est visible si le Role autorise au moins une de ses sections
  /// (boutiques, employés, abonnement) — R18.3.
  bool _canSeeAdmin(MerchantRole? role) {
    return RbacGate.isAllowedOrDenied(role, AppFeature.storeManagement) ||
        RbacGate.isAllowedOrDenied(role, AppFeature.employeeManagement) ||
        RbacGate.isAllowedOrDenied(role, AppFeature.subscriptionManagement);
  }
}

/// Spécification déclarative d'une tuile de navigation (avec gate RBAC).
class _NavSpec {
  const _NavSpec({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.route,
    this.feature,
    this.visible,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final String route;

  /// Fonction RBAC associée (`null` = toujours visible).
  final AppFeature? feature;

  /// Visibilité explicite, prioritaire sur [feature] lorsqu'elle est fournie.
  final bool? visible;
}

/// Section « Intelligence » du hub (couche RAG/OCR) — câblage tâche 11.1.
///
/// Regroupe les points d'entrée de la couche intelligence en réutilisant les
/// gardes existantes :
///  - **Alimentation du stock (OCR)** : visible selon le RBAC `AppFeature.stock`
///    (Propriétaire, Gestionnaire, Magasinier) — point d'entrée vers l'écran
///    d'alimentation du stock par OCR (R10.1).
///  - **Assistant intelligent (RAG)** : gardé par l'abonnement via [FeatureGate]
///    (`ai_assistant`) — accessible aux rôles autorisés (R3.5).
///  - **Import de documents (RAG)** : réservé au **Propriétaire** (R1.1) ET gardé
///    par l'abonnement via [FeatureGate] (`rag_vectoriel`) — point d'entrée de
///    l'import documentaire (logo + documents alimentant le RAG, R12.3 → R1).
///
/// Le Backend reste l'autorité d'application du gating (R9.1) ; ces gardes ne
/// font que masquer/inviter côté UI (R8.7, R9.3).
class _IntelligenceSection extends ConsumerWidget {
  const _IntelligenceSection();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final role = ref.watch(currentRoleProvider);
    final isProprietaire = role == MerchantRole.proprietaire;
    final canFeedStock = RbacGate.isAllowedOrDenied(role, AppFeature.stock);

    final entries = <Widget>[];

    if (canFeedStock) {
      entries.add(
        const _NavTile(
          icon: Icons.inventory_2_rounded,
          title: 'Alimentation du stock',
          subtitle: 'Photo / import facture → entrée de stock (OCR)',
          route: StockFeedScreen.routeName,
        ),
      );
    }

    // Assistant intelligent (RAG) — gardé par l'abonnement (ai_assistant).
    entries.add(
      FeatureGate(
        featureKey: kFeatureAiAssistant,
        onUpgrade: () => Navigator.of(context).pushNamed('/subscription'),
        child: const _NavTile(
          icon: Icons.assistant_rounded,
          title: 'Assistant intelligent',
          subtitle: 'Posez une question sur vos données et documents',
          route: RagQueryScreen.routeName,
        ),
      ),
    );

    // Espace Base de connaissances — Propriétaire uniquement (R14.2) + abonnement
    // (rag_vectoriel). Espace optionnel post-onboarding réutilisant l'import
    // documentaire ; l'assistant reste utilisable via le RAG_Structurel (R14).
    if (isProprietaire) {
      entries.add(
        FeatureGate(
          featureKey: kFeatureRagVectoriel,
          onUpgrade: () => Navigator.of(context).pushNamed('/subscription'),
          child: const _NavTile(
            icon: Icons.menu_book_rounded,
            title: 'Base de connaissances',
            subtitle: "Logo & documents pour enrichir l'assistant (optionnel)",
            route: kKnowledgeBaseSpaceRoute,
          ),
        ),
      );
    }

    if (entries.isEmpty) return const SizedBox.shrink();

    final text = Theme.of(context).textTheme;
    final children = <Widget>[
      const SizedBox(height: AppSpacing.lg),
      Text('Intelligence', style: text.titleMedium),
      const SizedBox(height: AppSpacing.sm),
    ];
    for (var i = 0; i < entries.length; i++) {
      if (i > 0) children.add(const SizedBox(height: AppSpacing.md));
      children.add(entries[i]);
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: children,
    );
  }
}

/// En-tête affichant en permanence le nom de la Boutique_Active (R6.4).
class _ActiveStoreHeader extends ConsumerWidget {
  const _ActiveStoreHeader();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(storeSelectorControllerProvider);
    final text = Theme.of(context).textTheme;
    final name = state.activeStoreName;
    final hasStore = name.isNotEmpty;

    return AppCard(
      color: DesignTokens.surfaceMuted,
      onTap: state.hasMultipleStores
          ? () => Navigator.of(context).pushNamed('/admin')
          : null,
      child: Row(
        children: [
          const Icon(Icons.storefront_rounded, color: DesignTokens.accent),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Boutique active', style: text.bodySmall),
                Text(
                  hasStore ? name : 'Aucune boutique',
                  style: text.titleMedium,
                ),
              ],
            ),
          ),
          if (state.hasMultipleStores)
            const Icon(
              Icons.unfold_more_rounded,
              color: DesignTokens.textSecondary,
            ),
        ],
      ),
    );
  }
}

class _FeaturedVoiceCard extends StatelessWidget {
  const _FeaturedVoiceCard();

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Pressable(
      onTap: () => Navigator.of(context).pushNamed('/voice'),
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.lg),
        decoration: const BoxDecoration(
          gradient: DesignTokens.accentGradient,
          borderRadius: AppRadii.card,
          boxShadow: AppShadows.soft,
        ),
        child: Row(
          children: [
            Container(
              width: 56,
              height: 56,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.22),
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.mic_rounded, color: Colors.white, size: 30),
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Vente vocale',
                    style: text.titleLarge?.copyWith(color: Colors.white),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    'Dictez une vente en quelques secondes',
                    style: text.bodyMedium?.copyWith(
                      color: Colors.white.withValues(alpha: 0.9),
                    ),
                  ),
                ],
              ),
            ),
            const Icon(Icons.arrow_forward_rounded, color: Colors.white),
          ],
        ),
      ),
    );
  }
}

class _NavTile extends StatelessWidget {
  const _NavTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.route,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final String route;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return AppCard(
      onTap: () => Navigator.of(context).pushNamed(route),
      child: Row(
        children: [
          Container(
            width: 48,
            height: 48,
            decoration: BoxDecoration(
              color: DesignTokens.surfaceMuted,
              borderRadius: BorderRadius.circular(AppRadii.sm),
            ),
            child: Icon(icon, color: DesignTokens.accent),
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: text.titleMedium),
                const SizedBox(height: 2),
                Text(subtitle, style: text.bodyMedium),
              ],
            ),
          ),
          const Icon(
            Icons.chevron_right_rounded,
            color: DesignTokens.textSecondary,
          ),
        ],
      ),
    );
  }
}
