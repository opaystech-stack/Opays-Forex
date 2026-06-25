import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/voice_first_theme.dart';
import '../../voice_sale/presentation/listening_indicator.dart';
import '../application/rag_query_controller.dart';
import '../data/rag_repository.dart';

/// RagQueryScreen — écran de **Requete_IA** (RAG vectoriel + structuré) de la
/// couche intelligence (R3.5, R17.1, R17.3).
///
/// > Réutilisation : applique exclusivement la charte teal [VoiceFirstColors]
/// > (R17.1) et réutilise le [ListeningIndicator] de `mobile-voice-first-ui`
/// > pendant la capture vocale. L'orchestration est déléguée au
/// > [RagQueryController] (couche `application`), lui-même adossé au
/// > `RagRepository` réutilisé (tâche 7.5).
///
/// ## Principe
/// L'écran est dominé par un **Bouton_Micro** d'au moins 96×96 dp (R17.3,
/// [VoiceFirstDimensions.micButtonDp]) : au tap, une Requete_IA vocale est
/// capturée sur l'appareil puis soumise, et la Reponse_IA est **énoncée (TTS) et
/// affichée** (R3.5). Une saisie au clavier reste possible pour les
/// environnements bruyants. L'utilisateur choisit le périmètre de la question :
/// **Documents** (RAG vectoriel) ou **Données** (RAG structuré).
///
/// Tous les libellés, invites et messages sont en français (R17.5).
class RagQueryScreen extends ConsumerStatefulWidget {
  /// Construit l'écran de requête IA.
  const RagQueryScreen({super.key});

  /// Nom de route logique de l'écran de requête IA.
  ///
  /// Le câblage effectif dans le routeur partagé est consolidé par la tâche 11.1 ;
  /// cette constante évite la duplication d'une chaîne littérale entre écrans.
  static const String routeName = '/intelligence/requete-ia';

  /// Titre de l'écran (R17.5).
  static const String title = 'Assistant intelligent';

  /// Invite principale sous le Bouton_Micro (R17.5).
  static const String micPromptLabel = 'Appuyez pour poser une question';

  @override
  ConsumerState<RagQueryScreen> createState() => _RagQueryScreenState();
}

class _RagQueryScreenState extends ConsumerState<RagQueryScreen> {
  final TextEditingController _questionController = TextEditingController();

  @override
  void dispose() {
    _questionController.dispose();
    super.dispose();
  }

  void _onMicTap() {
    // Capture vocale + soumission déclenchées de façon non bloquante.
    unawaited(ref.read(ragQueryControllerProvider.notifier).askSpoken());
  }

  void _onSubmitText() {
    final text = _questionController.text;
    if (text.trim().isEmpty) return;
    unawaited(ref.read(ragQueryControllerProvider.notifier).submitText(text));
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(ragQueryControllerProvider);
    final notifier = ref.read(ragQueryControllerProvider.notifier);
    final isCapturing = state.phase == RagQueryPhase.capture;

    return Scaffold(
      backgroundColor: DesignTokens.voicePrimary,
      appBar: AppBar(
        backgroundColor: DesignTokens.voiceSurface,
        foregroundColor: DesignTokens.onVoicePrimary,
        title: const Text(
          RagQueryScreen.title,
          key: Key('rag_query_title'),
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _QueryTypeSelector(
                selected: state.type,
                onSelected: state.isBusy ? null : notifier.selectType,
              ),
              const SizedBox(height: 24),
              // --- Action principale : Bouton_Micro ≥ 96 dp (R17.3) ----------
              Center(
                child: isCapturing
                    ? const ListeningIndicator()
                    : _MicButton(
                        onTap: state.isBusy ? null : _onMicTap,
                      ),
              ),
              const SizedBox(height: 16),
              Text(
                isCapturing ? 'Parlez maintenant…' : RagQueryScreen.micPromptLabel,
                key: const Key('rag_mic_prompt'),
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: DesignTokens.onVoicePrimary,
                  fontSize: 20,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 24),
              _QuestionField(
                controller: _questionController,
                enabled: !state.isBusy,
                onSubmitted: _onSubmitText,
              ),
              const SizedBox(height: 24),
              if (state.phase == RagQueryPhase.envoi)
                const Center(
                  child: Padding(
                    padding: EdgeInsets.symmetric(vertical: 12),
                    child: CircularProgressIndicator(
                      key: Key('rag_query_loading'),
                      color: DesignTokens.voiceAccent,
                    ),
                  ),
                ),
              if (state.message != null)
                _MessageBanner(message: state.message!),
              if (state.reponse != null) _AnswerView(reponse: state.reponse!),
            ],
          ),
        ),
      ),
    );
  }
}

/// Sélecteur du périmètre de la Requete_IA : Documents (RAG vectoriel) ou
/// Données (RAG structuré). Libellés FR (R17.5), cibles ≥ 48 dp (R17.2).
class _QueryTypeSelector extends StatelessWidget {
  const _QueryTypeSelector({required this.selected, required this.onSelected});

  final RagQueryType selected;
  final ValueChanged<RagQueryType>? onSelected;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: _TypeChip(
            key: const Key('rag_type_document'),
            label: 'Documents',
            icon: Icons.description_outlined,
            isSelected: selected == RagQueryType.document,
            onTap: onSelected == null
                ? null
                : () => onSelected!(RagQueryType.document),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: _TypeChip(
            key: const Key('rag_type_data'),
            label: 'Données',
            icon: Icons.insights_outlined,
            isSelected: selected == RagQueryType.data,
            onTap:
                onSelected == null ? null : () => onSelected!(RagQueryType.data),
          ),
        ),
      ],
    );
  }
}

class _TypeChip extends StatelessWidget {
  const _TypeChip({
    required this.label,
    required this.icon,
    required this.isSelected,
    required this.onTap,
    super.key,
  });

  final String label;
  final IconData icon;
  final bool isSelected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final background =
        isSelected ? DesignTokens.voiceAccent : DesignTokens.voiceSurface;
    final foreground =
        isSelected ? DesignTokens.onVoiceAccent : DesignTokens.onVoicePrimary;
    return Material(
      color: background,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Container(
          // Cible tactile ≥ 48 dp (R17.2).
          constraints: const BoxConstraints(
            minHeight: VoiceFirstDimensions.minTouchTargetDp,
          ),
          alignment: Alignment.center,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, color: foreground, size: 20),
              const SizedBox(width: 8),
              Flexible(
                child: Text(
                  label,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: foreground,
                    fontSize: 16,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Bouton_Micro géant — action principale, cible tactile ≥ 96×96 dp (R17.3),
/// teal accent (R17.1). Désactivé (`onTap == null`) pendant un appel en cours.
class _MicButton extends StatelessWidget {
  const _MicButton({required this.onTap});

  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    // Diamètre confortable, strictement ≥ au minimum de 96 dp (R17.3).
    const diameter = VoiceFirstDimensions.micButtonDp;
    final enabled = onTap != null;
    return Semantics(
      button: true,
      enabled: enabled,
      label: RagQueryScreen.micPromptLabel,
      child: Material(
        color: enabled
            ? DesignTokens.voiceAccent
            : DesignTokens.voiceAccent.withValues(alpha: 0.4),
        shape: const CircleBorder(),
        elevation: 6,
        child: InkWell(
          key: const Key('rag_mic_button'),
          customBorder: const CircleBorder(),
          onTap: onTap,
          child: const SizedBox(
            width: diameter,
            height: diameter,
            child: Icon(
              Icons.mic_rounded,
              size: 48,
              color: DesignTokens.onVoiceAccent,
              semanticLabel: 'Micro',
            ),
          ),
        ),
      ),
    );
  }
}

/// Champ de saisie textuelle d'une Requete_IA (alternative au vocal), avec
/// bouton d'envoi. Libellés FR (R17.5).
class _QuestionField extends StatelessWidget {
  const _QuestionField({
    required this.controller,
    required this.enabled,
    required this.onSubmitted,
  });

  final TextEditingController controller;
  final bool enabled;
  final VoidCallback onSubmitted;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: TextField(
            key: const Key('rag_question_field'),
            controller: controller,
            enabled: enabled,
            minLines: 1,
            maxLines: 3,
            textInputAction: TextInputAction.send,
            onSubmitted: (_) => onSubmitted(),
            style: const TextStyle(color: DesignTokens.onVoicePrimary),
            decoration: InputDecoration(
              hintText: 'Saisir une question…',
              hintStyle:
                  const TextStyle(color: DesignTokens.onVoicePrimaryMuted),
              filled: true,
              fillColor: DesignTokens.voiceSurface,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(12),
                borderSide: BorderSide.none,
              ),
            ),
          ),
        ),
        const SizedBox(width: 12),
        SizedBox(
          // Cible tactile ≥ 48 dp (R17.2).
          width: VoiceFirstDimensions.minTouchTargetDp,
          height: VoiceFirstDimensions.minTouchTargetDp,
          child: Material(
            color: DesignTokens.voiceAccent,
            borderRadius: BorderRadius.circular(12),
            child: InkWell(
              key: const Key('rag_send_button'),
              borderRadius: BorderRadius.circular(12),
              onTap: enabled ? onSubmitted : null,
              child: const Icon(
                Icons.send_rounded,
                color: DesignTokens.onVoiceAccent,
                semanticLabel: 'Envoyer la question',
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// Bandeau de message français non bloquant (erreur réseau, dictée non
/// comprise…). Jamais de token ni de secret (R16.3).
class _MessageBanner extends StatelessWidget {
  const _MessageBanner({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const Key('rag_query_message'),
      width: double.infinity,
      margin: const EdgeInsets.only(top: 8),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: DesignTokens.voiceSurface,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        message,
        style: const TextStyle(
          color: DesignTokens.onVoicePrimaryMuted,
          fontSize: 16,
        ),
      ),
    );
  }
}

/// Affichage de la Reponse_IA : texte de la réponse, indicateur d'énoncé vocal
/// (TTS, R3.5) et sources éventuelles. Texte blanc sur fond teal (contraste AA).
class _AnswerView extends StatelessWidget {
  const _AnswerView({required this.reponse});

  final ReponseIa reponse;

  @override
  Widget build(BuildContext context) {
    final answerText = reponse.empty || reponse.answer.isEmpty
        ? 'Aucune information correspondante n’est disponible.'
        : reponse.answer;
    return Container(
      key: const Key('rag_answer_view'),
      width: double.infinity,
      margin: const EdgeInsets.only(top: 8),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: DesignTokens.voiceSurface,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(
                Icons.assistant_rounded,
                color: DesignTokens.voiceAccent,
                size: 22,
              ),
              const SizedBox(width: 8),
              const Text(
                'Réponse',
                style: TextStyle(
                  color: DesignTokens.onVoicePrimary,
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const Spacer(),
              if (reponse.spoken)
                const Icon(
                  key: Key('rag_answer_spoken'),
                  Icons.volume_up_rounded,
                  color: DesignTokens.onVoicePrimaryMuted,
                  size: 20,
                  semanticLabel: 'Réponse énoncée à voix haute',
                ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            answerText,
            key: const Key('rag_answer_text'),
            style: const TextStyle(
              color: DesignTokens.onVoicePrimary,
              fontSize: 18,
            ),
          ),
          if (reponse.sources.isNotEmpty) ...[
            const SizedBox(height: 12),
            Text(
              'Sources : ${reponse.sources.join(', ')}',
              key: const Key('rag_answer_sources'),
              style: const TextStyle(
                color: DesignTokens.onVoicePrimaryMuted,
                fontSize: 14,
              ),
            ),
          ],
        ],
      ),
    );
  }
}
