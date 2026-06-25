import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/voice_first_theme.dart';
import '../application/stock_feed_controller.dart';
import '../domain/brouillon_alimentation.dart';

/// StockFeedScreen — Écran d'**alimentation du stock par OCR** (R10.1, R10.4,
/// R10.5, R17.1).
///
/// Affiché dans la gestion de stock, il propose un bouton d'alimentation par
/// **photo** et par **import de facture** au format **PDF** ou **Excel** (R10.1).
/// Au choix d'une source, le [StockFeedController] sélectionne le document
/// (via le [StockFeedFilePicker] injecté) puis lance l'extraction OCR
/// (réutilisation de `IntelligenceOcrService`, tâche 7.1).
///
/// ## Issues, toujours non bloquantes (offline-first non négociable)
/// - **Succès** : un [BrouillonAlimentation] est exposé puis l'écran enchaîne
///   vers la révision (tâche 9.2) via la route nommée [reviewRouteName].
/// - **Hors réseau** (R10.4) : message français indiquant que l'extraction sera
///   effectuée au retour du réseau (demande mise en `File_Sync`).
/// - **Extraction vide / échec** (R10.5) : message français invitant à réessayer
///   ou à saisir les articles manuellement.
///
/// ## Charte & accessibilité (R17.1, R17.2, R17.5)
/// Applique la palette [VoiceFirstColors] (teal), des cibles tactiles ≥ 48 dp
/// ([VoiceFirstDimensions.minTouchTargetDp]) et des libellés exclusivement en
/// français.
class StockFeedScreen extends ConsumerWidget {
  /// Construit l'écran d'alimentation du stock par OCR.
  ///
  /// [onOpenReview] est un seam d'injection optionnel : par défaut, l'écran
  /// navigue vers la révision (tâche 9.2) via [Navigator.pushNamed] en utilisant
  /// la route nommée [reviewRouteName] (câblée en tâche 11.1). Les tests peuvent
  /// fournir un rappel pour observer la navigation sans routeur enregistré.
  const StockFeedScreen({super.key, this.onOpenReview});

  /// Nom de route de l'écran d'alimentation du stock par OCR (câblage en 11.1).
  static const String routeName = '/intelligence/stock-feed';

  /// Nom de route de l'écran de **révision** du brouillon (tâche 9.2), vers
  /// lequel cet écran navigue en cas de succès. Le câblage effectif des routes
  /// est consolidé en tâche 11.1 ; on ne référence ici que la constante.
  static const String reviewRouteName = '/intelligence/stock-feed/review';

  /// Titre de l'écran (FR, R17.5).
  static const String title = 'Alimentation du stock';

  /// Seam de navigation vers la révision (tâche 9.2).
  final void Function(BuildContext context, BrouillonAlimentation draft)?
      onOpenReview;

  void _openReview(
    BuildContext context,
    WidgetRef ref,
    BrouillonAlimentation draft,
  ) {
    // Réinitialise l'état après avoir transmis le brouillon, pour repartir d'un
    // écran propre au retour de la révision.
    ref.read(stockFeedControllerProvider.notifier).reset();
    if (onOpenReview != null) {
      onOpenReview!(context, draft);
      return;
    }
    Navigator.of(context).pushNamed(reviewRouteName, arguments: draft);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Navigation en effet de bord lorsque le brouillon devient exploitable.
    ref.listen<StockFeedState>(stockFeedControllerProvider, (previous, next) {
      if (next.isReady) {
        _openReview(context, ref, next.draft!);
      }
    });

    final state = ref.watch(stockFeedControllerProvider);

    return Theme(
      data: VoiceFirstTheme.light,
      child: Scaffold(
        backgroundColor: DesignTokens.voicePrimary,
        appBar: AppBar(
          backgroundColor: DesignTokens.voiceSurface,
          foregroundColor: DesignTokens.onVoicePrimary,
          title: const Text(title),
        ),
        body: SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  "Alimentez votre stock à partir d'une facture d'achat : "
                  'prenez une photo ou importez un fichier PDF ou Excel.',
                  key: Key('stock_feed_intro'),
                  style: TextStyle(
                    color: DesignTokens.onVoicePrimaryMuted,
                    fontSize: 16,
                  ),
                ),
                const SizedBox(height: 24),
                _FeedButton(
                  key: const Key('stock_feed_photo_button'),
                  icon: Icons.photo_camera_rounded,
                  label: 'Photographier une facture',
                  enabled: !state.isWorking,
                  onPressed: () => _feed(ref, StockFeedPickSource.photo),
                ),
                const SizedBox(height: 16),
                _FeedButton(
                  key: const Key('stock_feed_pdf_button'),
                  icon: Icons.picture_as_pdf_rounded,
                  label: 'Importer un PDF',
                  enabled: !state.isWorking,
                  onPressed: () => _feed(ref, StockFeedPickSource.pdf),
                ),
                const SizedBox(height: 16),
                _FeedButton(
                  key: const Key('stock_feed_excel_button'),
                  icon: Icons.table_chart_rounded,
                  label: 'Importer un fichier Excel',
                  enabled: !state.isWorking,
                  onPressed: () => _feed(ref, StockFeedPickSource.excel),
                ),
                const SizedBox(height: 32),
                if (state.isWorking) const _WorkingIndicator(),
                if (state.message != null)
                  _FeedMessage(
                    message: state.message!,
                    onOpenSettings: state.canOpenSettings
                        ? () => ref
                            .read(stockFeedControllerProvider.notifier)
                            .openDeviceSettings()
                        : null,
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _feed(WidgetRef ref, StockFeedPickSource source) {
    ref.read(stockFeedControllerProvider.notifier).feed(source);
  }
}

/// Bouton d'alimentation (photo / import), cible tactile ≥ 48 dp (R17.2),
/// teal accent (R17.1), libellé FR (R17.5).
class _FeedButton extends StatelessWidget {
  const _FeedButton({
    required this.icon,
    required this.label,
    required this.onPressed,
    required this.enabled,
    super.key,
  });

  final IconData icon;
  final String label;
  final VoidCallback onPressed;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    return ConstrainedBox(
      constraints: const BoxConstraints(
        minHeight: VoiceFirstDimensions.minTouchTargetDp,
      ),
      child: ElevatedButton.icon(
        onPressed: enabled ? onPressed : null,
        style: ElevatedButton.styleFrom(
          backgroundColor: DesignTokens.voiceAccent,
          foregroundColor: DesignTokens.onVoiceAccent,
          disabledBackgroundColor: DesignTokens.voiceSurface,
          disabledForegroundColor: DesignTokens.onVoicePrimaryMuted,
          minimumSize: const Size.fromHeight(
            VoiceFirstDimensions.minTouchTargetDp,
          ),
          textStyle: const TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.w600,
          ),
        ),
        icon: Icon(icon, size: 24),
        label: Text(label),
      ),
    );
  }
}

/// Indicateur d'extraction en cours (non bloquant pour le cœur métier).
class _WorkingIndicator extends StatelessWidget {
  const _WorkingIndicator();

  @override
  Widget build(BuildContext context) {
    return const Column(
      key: Key('stock_feed_working'),
      children: [
        CircularProgressIndicator(color: DesignTokens.voiceAccent),
        SizedBox(height: 16),
        Text(
          'Extraction de la facture en cours…',
          textAlign: TextAlign.center,
          style: TextStyle(
            color: DesignTokens.onVoicePrimaryMuted,
            fontSize: 16,
          ),
        ),
      ],
    );
  }
}

/// Message français non bloquant (hors réseau / extraction vide / échec /
/// permission refusée). Lorsque [onOpenSettings] est fourni (permission
/// refusée, R21.4), un bouton « Ouvrir les réglages » est proposé.
class _FeedMessage extends StatelessWidget {
  const _FeedMessage({required this.message, this.onOpenSettings});

  final String message;
  final VoidCallback? onOpenSettings;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const Key('stock_feed_message'),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: DesignTokens.voiceSurface,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(
                Icons.info_outline_rounded,
                color: DesignTokens.onVoicePrimaryMuted,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  message,
                  style: const TextStyle(
                    color: DesignTokens.onVoicePrimary,
                    fontSize: 16,
                  ),
                ),
              ),
            ],
          ),
          if (onOpenSettings != null) ...[
            const SizedBox(height: 12),
            ConstrainedBox(
              constraints: const BoxConstraints(
                minHeight: VoiceFirstDimensions.minTouchTargetDp,
              ),
              child: TextButton.icon(
                key: const Key('stock_feed_open_settings_button'),
                onPressed: onOpenSettings,
                style: TextButton.styleFrom(
                  foregroundColor: DesignTokens.voiceAccent,
                  minimumSize: const Size.fromHeight(
                    VoiceFirstDimensions.minTouchTargetDp,
                  ),
                ),
                icon: const Icon(Icons.settings_rounded),
                label: const Text('Ouvrir les réglages'),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
