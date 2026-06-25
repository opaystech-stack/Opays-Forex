import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/rbac_gate.dart';
import '../../../core/providers.dart';
import '../../../core/theme/voice_first_theme.dart';
import '../application/feature_gating_controller.dart' show kFeatureRagVectoriel;
import 'feature_gate.dart';
import 'onboarding_questionnaire_screen.dart';
import 'rag_query_screen.dart';

/// Nom de route de l'`Espace_Base_Connaissances` (R14.1).
///
/// Le câblage effectif dans le routeur partagé relève de la tâche 15.1 ; cette
/// constante évite toute chaîne magique dupliquée entre l'appelant et l'écran.
const String kKnowledgeBaseSpaceRoute = '/intelligence/base-connaissances';

/// Message français rappelant que l'assistant reste utilisable **sans** logo ni
/// `Document_Entreprise`, via le RAG_Structurel (données métier) — R14.4.
const String kKnowledgeBaseAssistantAlwaysAvailableMessage =
    "L'assistant reste utilisable sans logo ni document : vos questions sur vos "
    'ventes, votre stock et vos dépenses sont traitées à partir de vos données '
    'métier.';

/// Message français affiché lorsqu'un Role autre que Propriétaire atteint
/// l'espace (R14.2). L'accès reste réservé au Patron.
const String kKnowledgeBaseRestrictedMessage =
    "L'espace Base de connaissances est réservé au Propriétaire.";

/// KnowledgeBaseSpaceScreen — `Espace_Base_Connaissances` optionnel et différé
/// (R14).
///
/// ## Rôle
/// - Espace **optionnel**, accessible **après l'Onboarding_Express** (R14.1),
///   permettant l'enrichissement du RAG_Vectoriel par le logo et les
///   `Document_Entreprise`.
/// - **Réservé au Propriétaire** (R14.2) : tout autre Role n'y voit qu'un
///   message d'accès restreint (le Backend reste l'autorité d'application —
///   ce masquage UI est une couche complémentaire, OWASP A01).
/// - **Réutilise** le parcours d'import documentaire d'`intelligent-stock-rag-ocr`
///   sans le redéfinir (R14.3) : l'import est délégué à
///   [OnboardingQuestionnaireScreen] (logo + documents → RAG), via la route
///   [kOnboardingQuestionnaireRoute], gardée par l'abonnement
///   (`rag_vectoriel`) au moyen de [FeatureGate].
/// - **N'impose jamais** d'enrichissement : l'assistant reste utilisable via le
///   RAG_Structurel sans aucune pièce (R14.4), point d'entrée vers
///   [RagQueryScreen] toujours offert.
///
/// ## Charte & accessibilité
/// Applique la `Charte_Unifiee` (registre teal du [VoiceFirstTheme] cohérent
/// avec l'écran d'import réutilisé) ; toutes les cibles tactiles respectent la
/// taille minimale de 48 dp ([VoiceFirstDimensions.minTouchTargetDp]) ; tous les
/// libellés sont en français.
class KnowledgeBaseSpaceScreen extends ConsumerWidget {
  /// Construit l'écran de l'Espace_Base_Connaissances.
  const KnowledgeBaseSpaceScreen({super.key});

  /// Nom de route exposé pour le câblage du routeur (tâche 15.1).
  static const String routeName = kKnowledgeBaseSpaceRoute;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final role = ref.watch(currentRoleProvider);
    final isProprietaire = role == MerchantRole.proprietaire;

    return Theme(
      data: VoiceFirstTheme.light,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Base de connaissances'),
          backgroundColor: DesignTokens.voicePrimary,
          foregroundColor: DesignTokens.onVoicePrimary,
        ),
        body: SafeArea(
          child: isProprietaire
              ? const _KnowledgeBaseBody()
              : const _RestrictedAccessView(),
        ),
      ),
    );
  }
}

/// Vue affichée à tout Role non Propriétaire : accès restreint (R14.2).
class _RestrictedAccessView extends StatelessWidget {
  const _RestrictedAccessView();

  @override
  Widget build(BuildContext context) {
    return const Center(
      child: Padding(
        padding: EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(
              Icons.lock_outline,
              color: DesignTokens.onVoicePrimaryMuted,
              size: 48,
            ),
            SizedBox(height: 16),
            Text(
              kKnowledgeBaseRestrictedMessage,
              key: Key('kb_restricted'),
              textAlign: TextAlign.center,
              style: TextStyle(
                color: DesignTokens.onVoicePrimary,
                fontSize: VoiceFirstDimensions.listLabelSp,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Corps de l'espace pour le Propriétaire (R14.1, R14.3, R14.4).
class _KnowledgeBaseBody extends StatelessWidget {
  const _KnowledgeBaseBody();

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: <Widget>[
        const Text(
          "Enrichir l'assistant (optionnel)",
          style: TextStyle(
            color: DesignTokens.onVoicePrimary,
            fontSize: VoiceFirstDimensions.summaryFieldSp,
            fontWeight: FontWeight.bold,
          ),
        ),
        const SizedBox(height: 8),
        const Text(
          'Ajoutez votre logo et vos documents quand vous le souhaitez, '
          'après votre inscription. Cet espace est entièrement facultatif.',
          style: TextStyle(color: DesignTokens.onVoicePrimaryMuted),
        ),
        const SizedBox(height: 20),

        // Import documentaire réutilisé d'`intelligent-stock-rag-ocr` (R14.3),
        // gardé par l'abonnement (rag_vectoriel) — l'UI ne fait que masquer ;
        // le Backend reste l'autorité d'application du gating.
        FeatureGate(
          featureKey: kFeatureRagVectoriel,
          onUpgrade: () => Navigator.of(context).pushNamed('/subscription'),
          child: _KnowledgeBaseTile(
            key: const Key('kb_import_documents'),
            icon: Icons.upload_file_rounded,
            title: 'Importer logo & documents',
            subtitle: "Alimentez l'assistant avec vos documents d'entreprise",
            onTap: () => Navigator.of(context)
                .pushNamed(kOnboardingQuestionnaireRoute),
          ),
        ),
        const SizedBox(height: 24),

        // Rappel R14.4 : l'assistant reste utilisable sans logo ni document.
        const _AssistantAlwaysAvailableNote(),
        const SizedBox(height: 12),
        _KnowledgeBaseTile(
          key: const Key('kb_open_assistant'),
          icon: Icons.assistant_rounded,
          title: "Ouvrir l'assistant",
          subtitle: 'Posez une question sur vos données métier',
          onTap: () =>
              Navigator.of(context).pushNamed(RagQueryScreen.routeName),
        ),
      ],
    );
  }
}

/// Note non bloquante rappelant la disponibilité de l'assistant via le
/// RAG_Structurel sans aucune pièce jointe (R14.4).
class _AssistantAlwaysAvailableNote extends StatelessWidget {
  const _AssistantAlwaysAvailableNote();

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const Key('kb_assistant_note'),
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: DesignTokens.voiceSurface,
        borderRadius: BorderRadius.circular(12),
      ),
      child: const Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(
            Icons.info_outline,
            color: DesignTokens.voiceAccent,
          ),
          SizedBox(width: 12),
          Expanded(
            child: Text(
              kKnowledgeBaseAssistantAlwaysAvailableMessage,
              style: TextStyle(color: DesignTokens.onVoicePrimary),
            ),
          ),
        ],
      ),
    );
  }
}

/// Tuile d'action ≥ 48 dp, alignée sur la charte teal de l'espace.
class _KnowledgeBaseTile extends StatelessWidget {
  const _KnowledgeBaseTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
    super.key,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: DesignTokens.voiceSurface,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: ConstrainedBox(
          constraints: const BoxConstraints(
            minHeight: VoiceFirstDimensions.minTouchTargetDp,
          ),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: <Widget>[
                Icon(icon, color: DesignTokens.voiceAccent),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        title,
                        style: const TextStyle(
                          color: DesignTokens.onVoicePrimary,
                          fontWeight: FontWeight.w700,
                          fontSize: VoiceFirstDimensions.listLabelSp,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        subtitle,
                        style: const TextStyle(
                          color: DesignTokens.onVoicePrimaryMuted,
                        ),
                      ),
                    ],
                  ),
                ),
                const Icon(
                  Icons.chevron_right_rounded,
                  color: DesignTokens.onVoicePrimaryMuted,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
