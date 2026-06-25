import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/voice_first_theme.dart';
import '../../onboarding/domain/onboarding_question.dart';
import '../application/onboarding_questionnaire_controller.dart';

/// Nom de route de l'écran d'onboarding questionnaire (R12.1).
///
/// Le câblage effectif dans le routeur est consolidé par la tâche 11.1 ; cette
/// constante évite toute chaîne magique dupliquée entre l'appelant et l'écran.
const String kOnboardingQuestionnaireRoute = '/intelligence/onboarding';

/// OnboardingQuestionnaireScreen — questionnaire d'onboarding documentaire
/// affiché au premier enregistrement (R12.1, R12.2, R12.4).
///
/// ## Rôle
/// - Présente un questionnaire d'informations d'entreprise **à choix multiples**
///   (R12.1) piloté par [OnboardingQuestionnaireController].
/// - Propose l'ajout **facultatif** d'un logo et de `Document_Entreprise`
///   (R12.2), tout en autorisant la complétion **sans aucune pièce** (R12.4).
/// - À la validation, délègue la persistance offline-first au repository (via le
///   contrôleur) puis notifie [onCompleted].
///
/// ## Charte & accessibilité (R17)
/// Applique la charte teal [VoiceFirstTheme]/[VoiceFirstColors] ; toutes les
/// cibles tactiles (choix, boutons de pièces, bouton « Terminer ») respectent la
/// taille minimale de 48 dp ([VoiceFirstDimensions.minTouchTargetDp]) ; tous les
/// libellés sont en français (R17.1, R17.2, R17.5).
class OnboardingQuestionnaireScreen extends ConsumerWidget {
  /// Construit l'écran d'onboarding questionnaire.
  ///
  /// [onCompleted] est invoqué une fois le profil enregistré dans le
  /// Stockage_Local (R12.5), par exemple pour quitter l'onboarding.
  const OnboardingQuestionnaireScreen({super.key, this.onCompleted});

  /// Rappel invoqué après un enregistrement réussi du profil (R12.5).
  final VoidCallback? onCompleted;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    ref.listen<OnboardingQuestionnaireState>(
      onboardingQuestionnaireControllerProvider,
      (previous, next) {
        if (next.isCompleted && previous?.isCompleted != true) {
          onCompleted?.call();
        }
      },
    );

    final state = ref.watch(onboardingQuestionnaireControllerProvider);
    final controller =
        ref.read(onboardingQuestionnaireControllerProvider.notifier);

    return Theme(
      data: VoiceFirstTheme.light,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Bienvenue'),
          backgroundColor: DesignTokens.voicePrimary,
          foregroundColor: DesignTokens.onVoicePrimary,
        ),
        body: SafeArea(
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: <Widget>[
              const Text(
                'Parlez-nous de votre commerce',
                style: TextStyle(
                  color: DesignTokens.onVoicePrimary,
                  fontSize: VoiceFirstDimensions.summaryFieldSp,
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: 8),
              const Text(
                "Ces informations aident l'assistant à mieux connaître "
                'votre activité. Le logo et les documents sont facultatifs.',
                style: TextStyle(color: DesignTokens.onVoicePrimaryMuted),
              ),
              const SizedBox(height: 24),
              for (final question in state.questions) ...<Widget>[
                _QuestionBlock(
                  question: question,
                  selectedValue: state.answerFor(question.id),
                  enabled: !state.isSubmitting,
                  onSelected: (value) =>
                      controller.selectAnswer(question.id, value),
                ),
                const SizedBox(height: 20),
              ],
              const Divider(color: DesignTokens.onVoicePrimaryMuted),
              const SizedBox(height: 8),
              _AttachmentsSection(
                state: state,
                onAddLogo: controller.pickAndAttachLogo,
                onRemoveLogo: controller.removeLogo,
                onAddDocument: controller.pickAndAttachDocument,
                onRemoveDocument: controller.removeDocument,
              ),
              if (state.status == OnboardingSubmitStatus.error &&
                  state.errorMessage != null) ...<Widget>[
                const SizedBox(height: 16),
                Text(
                  state.errorMessage!,
                  key: const Key('onb_error'),
                  style: const TextStyle(
                    color: Color(0xFFFFB4A9),
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
              const SizedBox(height: 24),
              _SubmitButton(
                isSubmitting: state.isSubmitting,
                canSubmit: state.canSubmit,
                onSubmit: controller.submit,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Bloc d'une question à choix multiples (libellé + choix sélectionnables).
class _QuestionBlock extends StatelessWidget {
  const _QuestionBlock({
    required this.question,
    required this.selectedValue,
    required this.enabled,
    required this.onSelected,
  });

  final OnboardingQuestion question;
  final String? selectedValue;
  final bool enabled;
  final ValueChanged<String> onSelected;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Text(
          question.prompt,
          style: const TextStyle(
            color: DesignTokens.onVoicePrimary,
            fontSize: VoiceFirstDimensions.listLabelSp,
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 8),
        for (final option in question.options)
          _ChoiceTile(
            key: Key('onb_choice_${question.id}_${option.value}'),
            label: option.label,
            selected: selectedValue == option.value,
            enabled: enabled,
            onTap: () => onSelected(option.value),
          ),
      ],
    );
  }
}

/// Choix unique d'une question, garanti ≥ 48 dp de hauteur (R17.2).
class _ChoiceTile extends StatelessWidget {
  const _ChoiceTile({
    required this.label,
    required this.selected,
    required this.enabled,
    required this.onTap,
    super.key,
  });

  final String label;
  final bool selected;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Material(
        color: selected ? DesignTokens.voiceAccent : DesignTokens.voiceSurface,
        borderRadius: BorderRadius.circular(8),
        child: InkWell(
          onTap: enabled ? onTap : null,
          borderRadius: BorderRadius.circular(8),
          child: ConstrainedBox(
            constraints: const BoxConstraints(
              minHeight: VoiceFirstDimensions.minTouchTargetDp,
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(
                horizontal: 16,
                vertical: 12,
              ),
              child: Row(
                children: <Widget>[
                  Icon(
                    selected
                        ? Icons.radio_button_checked
                        : Icons.radio_button_unchecked,
                    color: selected
                        ? DesignTokens.onVoiceAccent
                        : DesignTokens.onVoicePrimaryMuted,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      label,
                      style: TextStyle(
                        color: selected
                            ? DesignTokens.onVoiceAccent
                            : DesignTokens.onVoicePrimary,
                        fontWeight:
                            selected ? FontWeight.w700 : FontWeight.w400,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Section des pièces facultatives : logo + `Document_Entreprise` (R12.2/R12.4).
class _AttachmentsSection extends StatelessWidget {
  const _AttachmentsSection({
    required this.state,
    required this.onAddLogo,
    required this.onRemoveLogo,
    required this.onAddDocument,
    required this.onRemoveDocument,
  });

  final OnboardingQuestionnaireState state;
  final Future<void> Function() onAddLogo;
  final VoidCallback onRemoveLogo;
  final Future<void> Function() onAddDocument;
  final ValueChanged<String> onRemoveDocument;

  @override
  Widget build(BuildContext context) {
    final enabled = !state.isSubmitting;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        const Text(
          'Pièces facultatives',
          style: TextStyle(
            color: DesignTokens.onVoicePrimary,
            fontSize: VoiceFirstDimensions.listLabelSp,
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 4),
        const Text(
          'Vous pouvez terminer sans rien joindre et les ajouter plus tard.',
          style: TextStyle(color: DesignTokens.onVoicePrimaryMuted),
        ),
        const SizedBox(height: 12),
        if (state.hasLogo)
          _AttachmentRow(
            key: const Key('onb_logo_row'),
            icon: Icons.image_outlined,
            label: 'Logo joint',
            onRemove: enabled ? onRemoveLogo : null,
          )
        else
          _AttachmentButton(
            key: const Key('onb_add_logo'),
            icon: Icons.add_photo_alternate_outlined,
            label: 'Ajouter un logo',
            onPressed: enabled ? onAddLogo : null,
          ),
        const SizedBox(height: 8),
        for (final ref in state.documentRefs)
          _AttachmentRow(
            key: Key('onb_doc_row_$ref'),
            icon: Icons.description_outlined,
            label: _documentLabel(ref),
            onRemove: enabled ? () => onRemoveDocument(ref) : null,
          ),
        _AttachmentButton(
          key: const Key('onb_add_document'),
          icon: Icons.note_add_outlined,
          label: 'Joindre un document',
          onPressed: enabled ? onAddDocument : null,
        ),
      ],
    );
  }

  /// Libellé affiché pour une référence de document (nom de fichier court).
  static String _documentLabel(String ref) {
    final normalized = ref.replaceAll(r'\', '/');
    final segment =
        normalized.contains('/') ? normalized.split('/').last : normalized;
    return segment.isEmpty ? 'Document joint' : segment;
  }
}

/// Bouton d'ajout d'une pièce, garanti ≥ 48 dp (R17.2).
class _AttachmentButton extends StatelessWidget {
  const _AttachmentButton({
    required this.icon,
    required this.label,
    required this.onPressed,
    super.key,
  });

  final IconData icon;
  final String label;
  final Future<void> Function()? onPressed;

  @override
  Widget build(BuildContext context) {
    return OutlinedButton.icon(
      onPressed: onPressed == null ? null : () => onPressed!(),
      icon: Icon(icon),
      label: Text(label),
      style: OutlinedButton.styleFrom(
        foregroundColor: DesignTokens.onVoicePrimary,
        side: const BorderSide(color: DesignTokens.voiceAccent),
        minimumSize: const Size(
          double.infinity,
          VoiceFirstDimensions.minTouchTargetDp,
        ),
        alignment: Alignment.centerLeft,
      ),
    );
  }
}

/// Ligne d'une pièce jointe avec action de retrait, garantie ≥ 48 dp (R17.2).
class _AttachmentRow extends StatelessWidget {
  const _AttachmentRow({
    required this.icon,
    required this.label,
    required this.onRemove,
    super.key,
  });

  final IconData icon;
  final String label;
  final VoidCallback? onRemove;

  @override
  Widget build(BuildContext context) {
    return ConstrainedBox(
      constraints: const BoxConstraints(
        minHeight: VoiceFirstDimensions.minTouchTargetDp,
      ),
      child: Row(
        children: <Widget>[
          Icon(icon, color: DesignTokens.voiceAccent),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              label,
              style: const TextStyle(color: DesignTokens.onVoicePrimary),
            ),
          ),
          IconButton(
            onPressed: onRemove,
            tooltip: 'Retirer',
            icon: const Icon(
              Icons.close,
              color: DesignTokens.onVoicePrimaryMuted,
            ),
          ),
        ],
      ),
    );
  }
}

/// Bouton « Terminer » de validation du questionnaire, ≥ 48 dp (R17.2).
class _SubmitButton extends StatelessWidget {
  const _SubmitButton({
    required this.isSubmitting,
    required this.canSubmit,
    required this.onSubmit,
  });

  final bool isSubmitting;
  final bool canSubmit;
  final Future<void> Function() onSubmit;

  @override
  Widget build(BuildContext context) {
    return ElevatedButton(
      key: const Key('onb_submit'),
      onPressed: canSubmit ? onSubmit : null,
      style: ElevatedButton.styleFrom(
        backgroundColor: DesignTokens.voiceAccent,
        foregroundColor: DesignTokens.onVoiceAccent,
        minimumSize: const Size(
          double.infinity,
          VoiceFirstDimensions.minTouchTargetDp,
        ),
      ),
      child: isSubmitting
          ? const SizedBox(
              height: 20,
              width: 20,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                color: DesignTokens.onVoiceAccent,
              ),
            )
          : const Text('Terminer'),
    );
  }
}
