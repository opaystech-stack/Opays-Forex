import 'package:flutter/material.dart';

import '../theme/voice_first_theme.dart';

/// `Mode_Vocal` — **état visuel** de l'App_Mobile (Requirement 17).
///
/// `VoiceModeOverlay` superpose un **panneau sombre élégant** par-dessus la
/// `Charte_Unifiee` pendant la capture vocale (R17.1), **sans introduire de
/// seconde feuille de style** : il ne consomme que les jetons du registre
/// teal foncé de [DesignTokens] (`voicePrimary`, `voiceSurface`, `voiceAccent`,
/// `onVoicePrimary`, `onVoicePrimaryMuted`) — R17.2.
///
/// Le `Mode_Vocal` n'est pas un thème parallèle : c'est un overlay conditionnel.
/// Lorsque [active] est `false`, le panneau est **entièrement retiré de l'arbre**
/// (l'enfant `Charte_Unifiee` est rendu seul) — fin de capture (R17.3).
///
/// ## Contraste garanti (R17.4)
/// Le panneau est un **aplat opaque** teal foncé ([DesignTokens.voicePrimary] →
/// [DesignTokens.voiceSurface]). Tout texte y est posé sur ce fond opaque, et
/// non sur un voile semi-transparent : le contraste ne dépend donc jamais de la
/// surface sous-jacente. Les couples utilisés sont validés AA :
///  * [DesignTokens.onVoicePrimary] (blanc) sur teal foncé ≈ 14.9:1 ;
///  * [DesignTokens.onVoicePrimaryMuted] sur teal foncé ≥ 4.5:1.
///
/// La méthode [meetsContrast] expose cette garantie pour les tests (Propriété 18).
class VoiceModeOverlay extends StatelessWidget {
  const VoiceModeOverlay({
    required this.active,
    required this.child,
    this.title = 'Mode vocal',
    this.message,
    this.content,
    this.onCancel,
    this.cancelLabel = 'Annuler',
    super.key,
  });

  /// `true` pendant la capture vocale : le panneau sombre est affiché par-dessus
  /// la `Charte_Unifiee` (R17.1). `false` : panneau retiré (R17.3).
  final bool active;

  /// Contenu de la `Charte_Unifiee` (surface standard) sur lequel s'applique le
  /// `Mode_Vocal`. Toujours présent dans l'arbre.
  final Widget child;

  /// Titre affiché en haut du panneau (texte blanc, contraste ≈ 14.9:1).
  final String title;

  /// Message secondaire optionnel (texte teal clair, contraste ≥ 4.5:1).
  final String? message;

  /// Contenu interactif central du `Mode_Vocal` (typiquement le `Bouton_Micro`).
  final Widget? content;

  /// Rappel d'annulation de la capture (retire le `Mode_Vocal`).
  final VoidCallback? onCancel;

  /// Libellé du bouton d'annulation.
  final String cancelLabel;

  /// Couleur de fond dominante du `Mode_Vocal` (registre teal foncé, R17.2).
  static const Color background = DesignTokens.voicePrimary;

  /// Couleur du texte principal du `Mode_Vocal` (blanc, R17.4).
  static const Color foreground = DesignTokens.onVoicePrimary;

  /// Couleur du texte secondaire du `Mode_Vocal` (teal clair, R17.4).
  static const Color foregroundMuted = DesignTokens.onVoicePrimaryMuted;

  /// `true` ssi les couples texte/fond du `Mode_Vocal` satisfont le seuil AA
  /// (≥ 4.5:1) sur le fond opaque du panneau (R17.4). Pièce réutilisable par les
  /// tests de contraste (Propriété 18) — s'appuie sur [wcagContrastRatio].
  static bool meetsContrast() =>
      wcagContrastRatio(foreground, background) >=
          VoiceFirstTheme.minContrastRatio &&
      wcagContrastRatio(foregroundMuted, background) >=
          VoiceFirstTheme.minContrastRatio;

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        child,
        // Le panneau sombre n'est présent dans l'arbre QUE pendant la capture :
        // une transition douce le pose puis le retire (R17.1, R17.3).
        Positioned.fill(
          child: IgnorePointer(
            ignoring: !active,
            child: AnimatedSwitcher(
              duration: DesignTokens.durationMedium,
              switchInCurve: Curves.easeOutCubic,
              switchOutCurve: Curves.easeInCubic,
              child: active
                  ? _VoiceModePanel(
                      key: const ValueKey('voice-mode-panel'),
                      title: title,
                      message: message,
                      content: content,
                      onCancel: onCancel,
                      cancelLabel: cancelLabel,
                    )
                  : const SizedBox.shrink(
                      key: ValueKey('voice-mode-absent'),
                    ),
            ),
          ),
        ),
      ],
    );
  }
}

/// Panneau opaque teal foncé constituant la surface visuelle du `Mode_Vocal`.
///
/// Rendu uniquement lorsque la capture est active. Aplat opaque garantissant le
/// contraste du texte indépendamment de la `Charte_Unifiee` sous-jacente (R17.4).
class _VoiceModePanel extends StatelessWidget {
  const _VoiceModePanel({
    required this.title,
    required this.message,
    required this.content,
    required this.onCancel,
    required this.cancelLabel,
    super.key,
  });

  final String title;
  final String? message;
  final Widget? content;
  final VoidCallback? onCancel;
  final String cancelLabel;

  @override
  Widget build(BuildContext context) {
    final message = this.message;

    return Semantics(
      container: true,
      label: 'Mode vocal actif',
      child: DecoratedBox(
        // Aplat opaque (gradient teal foncé) : aucune transparence, donc le
        // contraste du texte ne dépend pas de la surface sous-jacente (R17.4).
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [
              DesignTokens.voicePrimary,
              DesignTokens.voiceSurface,
            ],
          ),
        ),
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(DesignTokens.spaceLg),
            child: Column(
              children: [
                Align(
                  alignment: Alignment.topRight,
                  child: TextButton(
                    onPressed: onCancel,
                    style: TextButton.styleFrom(
                      foregroundColor: VoiceModeOverlay.foreground,
                    ),
                    child: Text(cancelLabel),
                  ),
                ),
                const Spacer(),
                Text(
                  title,
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                            color: VoiceModeOverlay.foreground,
                            fontWeight: DesignTokens.weightBold,
                          ) ??
                      const TextStyle(
                        color: VoiceModeOverlay.foreground,
                        fontWeight: DesignTokens.weightBold,
                      ),
                ),
                if (message != null) ...[
                  const SizedBox(height: DesignTokens.spaceSm),
                  Text(
                    message,
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.bodyLarge?.copyWith(
                              color: VoiceModeOverlay.foregroundMuted,
                            ) ??
                        const TextStyle(
                          color: VoiceModeOverlay.foregroundMuted,
                        ),
                  ),
                ],
                const SizedBox(height: DesignTokens.spaceXl),
                if (content != null) content!,
                const Spacer(flex: 2),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
