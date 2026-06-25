import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/design_tokens.dart';
import '../../../core/widgets/voice_mic_button.dart';
import '../application/assistant_controller.dart';
import '../data/rag_repository.dart';

/// AssistantSearchBar — `Barre_Recherche_Unique` de l'assistant (R11).
///
/// Présente l'assistant via **un seul champ de saisie** et **un seul
/// Bouton_Micro** (≥ 96 dp, R11.1, R11.4), **sans aucun sélecteur de source**
/// documentaire (« Documents » / « Données ») (R11.2). La Requete_IA — saisie
/// au clavier ou dictée — est transmise au Backend via `POST /ai/ask` **sans
/// indication de source** (R11.3) : le `Routeur_Semantique` décide seul de la
/// source RAG (R12) et renvoie une Reponse_IA en français (R12.3).
///
/// > Réutilisation, pas réinvention : le widget réutilise le [VoiceMicButton]
/// > de `core/widgets` et la `Charte_Unifiee` ([DesignTokens]) — aucune seconde
/// > feuille de style. L'orchestration est entièrement déléguée au
/// > [AssistantController] (couche `application`), adossé au [RagRepository].
///
/// Tous les libellés, invites et messages sont en français.
class AssistantSearchBar extends ConsumerStatefulWidget {
  /// Construit la barre de recherche unique de l'assistant.
  const AssistantSearchBar({super.key});

  /// Invite affichée dans le champ de saisie unique.
  static const String hintLabel = 'Posez votre question…';

  /// Libellé sous le Bouton_Micro unique.
  static const String micLabel = 'Parler à l’assistant';

  @override
  ConsumerState<AssistantSearchBar> createState() => _AssistantSearchBarState();
}

class _AssistantSearchBarState extends ConsumerState<AssistantSearchBar> {
  final TextEditingController _questionController = TextEditingController();

  @override
  void dispose() {
    _questionController.dispose();
    super.dispose();
  }

  void _onMicTap() {
    // Capture vocale + soumission déclenchées de façon non bloquante.
    unawaited(ref.read(assistantControllerProvider.notifier).askSpoken());
  }

  void _onSubmitText() {
    final text = _questionController.text;
    if (text.trim().isEmpty) return;
    unawaited(ref.read(assistantControllerProvider.notifier).submitText(text));
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(assistantControllerProvider);
    final isCapturing = state.phase == AssistantPhase.capture;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        // --- Champ de saisie UNIQUE (aucun sélecteur de source, R11.2) -------
        _QuestionField(
          controller: _questionController,
          enabled: !state.isBusy,
          onSubmitted: _onSubmitText,
        ),
        const SizedBox(height: DesignTokens.spaceLg),
        // --- Bouton_Micro UNIQUE ≥ 96 dp (R11.1, R11.4) ----------------------
        Center(
          child: VoiceMicButton(
            key: const Key('assistant_mic_button'),
            listening: isCapturing,
            onTap: state.isBusy ? () {} : _onMicTap,
            label: AssistantSearchBar.micLabel,
          ),
        ),
        const SizedBox(height: DesignTokens.spaceLg),
        if (state.phase == AssistantPhase.envoi)
          const Center(
            child: Padding(
              padding: EdgeInsets.symmetric(vertical: DesignTokens.spaceMd),
              child: CircularProgressIndicator(
                key: Key('assistant_loading'),
                color: DesignTokens.accent,
              ),
            ),
          ),
        if (state.message != null) _MessageBanner(message: state.message!),
        if (state.reponse != null) _AnswerView(reponse: state.reponse!),
      ],
    );
  }
}

/// Champ de saisie textuelle **unique** de la Requete_IA, avec bouton d'envoi.
///
/// C'est l'unique champ de l'assistant : il n'existe **aucun** chip/onglet de
/// sélection de source à ses côtés (R11.2). Libellés FR.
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
            key: const Key('assistant_question_field'),
            controller: controller,
            enabled: enabled,
            minLines: 1,
            maxLines: 3,
            textInputAction: TextInputAction.send,
            onSubmitted: (_) => onSubmitted(),
            style: const TextStyle(color: DesignTokens.textPrimary),
            decoration: InputDecoration(
              prefixIcon: const Icon(
                Icons.search_rounded,
                color: DesignTokens.textSecondary,
              ),
              hintText: AssistantSearchBar.hintLabel,
              hintStyle: const TextStyle(color: DesignTokens.textSecondary),
              filled: true,
              fillColor: DesignTokens.surfaceMuted,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(DesignTokens.radiusMd),
                borderSide: BorderSide.none,
              ),
            ),
          ),
        ),
        const SizedBox(width: DesignTokens.spaceMd),
        SizedBox(
          // Cible tactile ≥ 48 dp.
          width: 48,
          height: 48,
          child: Material(
            color: enabled
                ? DesignTokens.accent
                : DesignTokens.accent.withValues(alpha: 0.4),
            borderRadius: BorderRadius.circular(DesignTokens.radiusMd),
            child: InkWell(
              key: const Key('assistant_send_button'),
              borderRadius: BorderRadius.circular(DesignTokens.radiusMd),
              onTap: enabled ? onSubmitted : null,
              child: const Icon(
                Icons.send_rounded,
                color: Colors.white,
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
/// comprise…). Jamais de token ni de secret.
class _MessageBanner extends StatelessWidget {
  const _MessageBanner({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const Key('assistant_message'),
      width: double.infinity,
      margin: const EdgeInsets.only(top: DesignTokens.spaceSm),
      padding: const EdgeInsets.all(DesignTokens.spaceMd),
      decoration: BoxDecoration(
        color: DesignTokens.surfaceMuted,
        borderRadius: BorderRadius.circular(DesignTokens.radiusMd),
      ),
      child: Text(
        message,
        style: const TextStyle(
          color: DesignTokens.textSecondary,
          fontSize: 16,
        ),
      ),
    );
  }
}

/// Affichage de la Reponse_IA : texte de la réponse (en français, R12.3) et
/// indicateur d'énoncé vocal (TTS). **Aucune source n'est révélée** au
/// Commercant (R11.3, R12) : le périmètre RAG choisi par le Routeur_Semantique
/// reste interne.
class _AnswerView extends StatelessWidget {
  const _AnswerView({required this.reponse});

  final ReponseIa reponse;

  @override
  Widget build(BuildContext context) {
    final answerText = reponse.empty || reponse.answer.isEmpty
        ? 'Aucune information correspondante n’est disponible.'
        : reponse.answer;
    return Container(
      key: const Key('assistant_answer_view'),
      width: double.infinity,
      margin: const EdgeInsets.only(top: DesignTokens.spaceSm),
      padding: const EdgeInsets.all(DesignTokens.spaceMd),
      decoration: BoxDecoration(
        color: DesignTokens.surface,
        borderRadius: BorderRadius.circular(DesignTokens.radiusMd),
        boxShadow: DesignTokens.shadowSubtle,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(
                Icons.assistant_rounded,
                color: DesignTokens.accent,
                size: 22,
              ),
              const SizedBox(width: DesignTokens.spaceSm),
              const Text(
                'Réponse',
                style: TextStyle(
                  color: DesignTokens.textPrimary,
                  fontSize: 16,
                  fontWeight: DesignTokens.weightBold,
                ),
              ),
              const Spacer(),
              if (reponse.spoken)
                const Icon(
                  key: Key('assistant_answer_spoken'),
                  Icons.volume_up_rounded,
                  color: DesignTokens.textSecondary,
                  size: 20,
                  semanticLabel: 'Réponse énoncée à voix haute',
                ),
            ],
          ),
          const SizedBox(height: DesignTokens.spaceSm),
          Text(
            answerText,
            key: const Key('assistant_answer_text'),
            style: const TextStyle(
              color: DesignTokens.textPrimary,
              fontSize: 18,
            ),
          ),
        ],
      ),
    );
  }
}
