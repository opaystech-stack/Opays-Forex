import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/voice_first_theme.dart';
import '../application/voice_first_controller.dart';
import '../application/voice_first_state.dart';
import 'listening_indicator.dart';

/// VoiceFirstHomeScreen — Ecran_Accueil **voice-first** de la spec
/// `mobile-voice-first-ui` (Requirements 1, 2, 3.1, 8).
///
/// > Coexistence : écran **neuf**, totalement distinct de `VoiceHomeScreen`
/// > (mobile-merchant-suite, `voice_home_screen.dart`, câblé dans `main.dart`).
/// > Il est lié au `voiceFirstControllerProvider` (couche `application`) et
/// > applique exclusivement la charte teal [VoiceFirstTheme].
///
/// ## Principe
/// L'écran est **dominé par un unique Bouton_Micro géant** — l'action principale
/// (R1.1), d'au moins 96×96 dp (R1.2). Au tap, la capture vocale est démarrée
/// **de façon synchrone** (`startCapture`, R1.4). Pendant l'écoute, l'écran
/// affiche le [ListeningIndicator] et la transcription partielle en temps réel
/// (R1.6, R3.1).
///
/// Au plus une action principale et trois actions secondaires sont présentées
/// simultanément (R1.3) ; les actions secondaires restent accessibles même si
/// la reconnaissance vocale est indisponible (R2.5). Aucun message
/// « connexion requise » ni écran de chargement réseau bloquant n'est affiché
/// (offline-first, R2.4).
class VoiceFirstHomeScreen extends ConsumerWidget {
  /// Construit l'Ecran_Accueil voice-first.
  ///
  /// Les actions secondaires sont **optionnelles** et injectées par rappel afin
  /// de ne dépendre d'aucune route : seules les actions fournies sont rendues,
  /// dans la limite de trois (R1.3). Elles restent accessibles en toutes phases,
  /// y compris lorsque le STT est indisponible (R2.5).
  const VoiceFirstHomeScreen({
    super.key,
    this.onOpenCatalogue,
    this.onOpenHistory,
    this.onOpenSettings,
  });

  /// Action secondaire : ouvrir la Liste_Catalogue (optionnelle).
  final VoidCallback? onOpenCatalogue;

  /// Action secondaire : ouvrir l'historique des ventes (optionnelle).
  final VoidCallback? onOpenHistory;

  /// Action secondaire : ouvrir les réglages (optionnelle).
  final VoidCallback? onOpenSettings;

  /// Libellé d'invite de l'action principale (R1.5).
  static const String micPromptLabel = 'Parler pour vendre';

  /// Démarre la capture vocale **synchroniquement** au tap (R1.4).
  ///
  /// Le contrôleur est invoqué immédiatement : `startCapture` est appelé sans
  /// attente afin que la capture débute dans le même cycle d'évènement que le
  /// tap (< 300 ms), conformément à R1.4. La `Future` est volontairement non
  /// attendue (`unawaited`).
  void _onMicTap(WidgetRef ref) {
    unawaited(ref.read(voiceFirstControllerProvider.notifier).startCapture());
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(voiceFirstControllerProvider);
    final isListening = state.phase == CapturePhase.ecoute;

    return Scaffold(
      backgroundColor: DesignTokens.voicePrimary,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
          child: Column(
            children: [
              // --- Zone centrale : action principale dominante (R1.1) --------
              Expanded(
                child: Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (isListening)
                        const ListeningIndicator()
                      else
                        _MicButton(
                          onTap: () => _onMicTap(ref),
                        ),
                      const SizedBox(height: 24),
                      // Libellé d'invite « Parler pour vendre » (R1.5).
                      Text(
                        isListening ? 'Parlez maintenant…' : micPromptLabel,
                        key: const Key('mic_prompt_label'),
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          color: DesignTokens.onVoicePrimary,
                          fontSize: 24,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      // Transcription partielle en temps réel pendant l'écoute
                      // (R3.1).
                      if (isListening && state.partialTranscript.isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 20),
                          child: Text(
                            '« ${state.partialTranscript} »',
                            key: const Key('partial_transcript'),
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              color: DesignTokens.onVoicePrimaryMuted,
                              fontSize: 20,
                            ),
                          ),
                        ),
                      // Message français non bloquant (permission, dictée vide,
                      // indisponibilité STT…). Jamais « connexion requise »
                      // (R2.4), jamais de token (R9.3).
                      if (state.userMessage != null)
                        _UserMessage(
                          message: state.userMessage!,
                          showSettingsAction: state.sttUnavailable == false &&
                              onOpenSettings == null,
                          onOpenMicSettings: () => unawaited(
                            ref
                                .read(voiceFirstControllerProvider.notifier)
                                .openMicSettings(),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              // --- Actions secondaires (≤ 3) — toujours accessibles (R1.3,
              //     R2.5) ----------------------------------------------------
              _SecondaryActions(
                onOpenCatalogue: onOpenCatalogue,
                onOpenHistory: onOpenHistory,
                onOpenSettings: onOpenSettings,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Bouton_Micro géant — action principale visuellement dominante (R1.1), cible
/// tactile ≥ 96×96 dp (R1.2), en teal accent (R8.2).
class _MicButton extends StatelessWidget {
  const _MicButton({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    const diameter = VoiceFirstDimensions.micButtonDp * 2;
    return Semantics(
      button: true,
      label: VoiceFirstHomeScreen.micPromptLabel,
      child: Material(
        color: DesignTokens.voiceAccent,
        shape: const CircleBorder(),
        elevation: 6,
        child: InkWell(
          key: const Key('mic_button'),
          customBorder: const CircleBorder(),
          onTap: onTap,
          child: const SizedBox(
            // Cible tactile très au-delà du minimum de 96 dp (R1.2).
            width: diameter,
            height: diameter,
            child: Icon(
              Icons.mic_rounded,
              size: 96,
              color: DesignTokens.onVoiceAccent,
              semanticLabel: 'Micro',
            ),
          ),
        ),
      ),
    );
  }
}

/// Message utilisateur en français, non bloquant. Affiche optionnellement un
/// accès aux réglages micro (R2.2) sans jamais bloquer l'écran.
class _UserMessage extends StatelessWidget {
  const _UserMessage({
    required this.message,
    required this.showSettingsAction,
    required this.onOpenMicSettings,
  });

  final String message;
  final bool showSettingsAction;
  final VoidCallback onOpenMicSettings;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            message,
            key: const Key('voice_first_message'),
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: DesignTokens.onVoicePrimaryMuted,
              fontSize: 16,
            ),
          ),
          if (showSettingsAction)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: TextButton(
                key: const Key('open_mic_settings'),
                onPressed: onOpenMicSettings,
                child: const Text('Ouvrir les réglages'),
              ),
            ),
        ],
      ),
    );
  }
}

/// Rangée d'actions secondaires (au plus trois, R1.3). Seules les actions
/// fournies sont rendues ; elles restent accessibles même si la reconnaissance
/// vocale est indisponible (R2.5).
class _SecondaryActions extends StatelessWidget {
  const _SecondaryActions({
    this.onOpenCatalogue,
    this.onOpenHistory,
    this.onOpenSettings,
  });

  final VoidCallback? onOpenCatalogue;
  final VoidCallback? onOpenHistory;
  final VoidCallback? onOpenSettings;

  @override
  Widget build(BuildContext context) {
    final actions = <Widget>[
      if (onOpenCatalogue != null)
        _SecondaryAction(
          key: const Key('secondary_catalogue'),
          icon: Icons.inventory_2_outlined,
          label: 'Catalogue',
          onTap: onOpenCatalogue!,
        ),
      if (onOpenHistory != null)
        _SecondaryAction(
          key: const Key('secondary_history'),
          icon: Icons.history_rounded,
          label: 'Historique',
          onTap: onOpenHistory!,
        ),
      if (onOpenSettings != null)
        _SecondaryAction(
          key: const Key('secondary_settings'),
          icon: Icons.settings_outlined,
          label: 'Réglages',
          onTap: onOpenSettings!,
        ),
    ];

    if (actions.isEmpty) return const SizedBox.shrink();

    return Padding(
      padding: const EdgeInsets.only(top: 8, bottom: 8),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: actions,
      ),
    );
  }
}

/// Action secondaire individuelle : icône + libellé français, cible tactile
/// confortable.
class _SecondaryAction extends StatelessWidget {
  const _SecondaryAction({
    required this.icon,
    required this.label,
    required this.onTap,
    super.key,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, color: DesignTokens.onVoicePrimaryMuted, size: 28),
            const SizedBox(height: 4),
            Text(
              label,
              style: const TextStyle(
                color: DesignTokens.onVoicePrimaryMuted,
                fontSize: 14,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
