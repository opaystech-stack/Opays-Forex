import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/animated_dialog.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/voice_mic_button.dart';
import '../../../domain/money.dart';
import '../application/voice_sale_controller.dart';
import 'confirmation_dialog.dart';

/// Écran d'accueil vocal (Voice Home).
///
/// Fond blanc épuré, grand bouton micro arrondi avec animation d'ondes au
/// centre, et carte arrondie d'historique des ventes confirmées en bas. Tapoter
/// le micro démarre/arrête l'écoute ; à l'arrêt, le transcript est converti en
/// brouillon (`SaleDraft`, `SaleType.voice`) et une pop-up de confirmation
/// animée — le « portail » du pattern Gatekeeper — présente la commande dictée.
///
/// La Vente n'est persistée qu'à la confirmation explicite, via le
/// [VoiceSaleController] (qui délègue au Gatekeeper d'écriture
/// `SalesRepository.commitConfirmedSale`). Aucun message « connexion requise »
/// ni chargement réseau bloquant (R10.4) ; un avertissement de stock insuffisant
/// reste non bloquant (R10.5).
class VoiceHomeScreen extends ConsumerWidget {
  const VoiceHomeScreen({super.key});

  Future<void> _onMicTap(BuildContext context, WidgetRef ref) async {
    final controller = ref.read(voiceSaleControllerProvider.notifier);
    final state = ref.read(voiceSaleControllerProvider);

    if (!state.isListening) {
      await controller.startListening();
      return;
    }

    // Fin de l'écoute → construction du brouillon (en mémoire, rien n'est écrit).
    final hasDraft = await controller.stopAndBuildDraft();
    if (!hasDraft || !context.mounted) return;

    final draft = ref.read(voiceSaleControllerProvider).pendingDraft;
    final shortages = ref.read(voiceSaleControllerProvider).pendingShortages;
    if (draft == null) return;

    // Portail de confirmation obligatoire.
    final confirmed = await showAnimatedDialog<bool>(
      context: context,
      builder: (_) => ConfirmationDialogContent(
        draft: draft,
        shortages: shortages,
      ),
    );

    if (confirmed ?? false) {
      // Franchissement du portail → persistance via le Gatekeeper.
      await controller.confirmPendingSale();
    } else {
      controller.discardPendingSale();
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final text = Theme.of(context).textTheme;
    final state = ref.watch(voiceSaleControllerProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('OpaysBiz'),
        actions: [
          IconButton(
            tooltip: 'Toutes les fonctionnalités',
            icon: const Icon(Icons.grid_view_rounded),
            onPressed: () => Navigator.of(context).pushNamed('/home'),
          ),
        ],
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Column(
            children: [
              const SizedBox(height: AppSpacing.sm),
              Text(
                'Parlez. Vendez. Gérez.',
                style: text.titleLarge,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: AppSpacing.xs),
              Text(
                'Appuyez sur le micro et dictez votre vente.',
                style: text.bodyMedium,
                textAlign: TextAlign.center,
              ),
              Expanded(
                child: Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      VoiceMicButton(
                        listening: state.isListening,
                        onTap: () => _onMicTap(context, ref),
                      ),
                      if (state.isListening && state.transcript.isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: AppSpacing.lg),
                          child: Text(
                            '« ${state.transcript} »',
                            key: const Key('live_transcript'),
                            style: text.titleMedium,
                            textAlign: TextAlign.center,
                          ),
                        ),
                      if (state.message != null)
                        Padding(
                          padding: const EdgeInsets.only(top: AppSpacing.lg),
                          child: Text(
                            state.message!,
                            key: const Key('voice_message'),
                            style: text.bodyMedium,
                            textAlign: TextAlign.center,
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              _HistoryCard(entries: state.history),
            ],
          ),
        ),
      ),
    );
  }
}

class _HistoryCard extends StatelessWidget {
  const _HistoryCard({required this.entries});

  final List<ConfirmedSaleEntry> entries;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(
                Icons.history_rounded,
                size: 20,
                color: DesignTokens.textSecondary,
              ),
              const SizedBox(width: AppSpacing.sm),
              Text('Historique des ventes', style: text.titleMedium),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          if (entries.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
              child: Text(
                'Aucune vente pour le moment.',
                style: text.bodyMedium,
              ),
            )
          else
            ...entries.take(3).map(
                  (e) => AnimatedSize(
                    duration: AppDurations.medium,
                    child: Padding(
                      padding:
                          const EdgeInsets.symmetric(vertical: AppSpacing.sm),
                      child: Row(
                        children: [
                          Container(
                            width: 40,
                            height: 40,
                            decoration: BoxDecoration(
                              color: DesignTokens.surfaceMuted,
                              borderRadius:
                                  BorderRadius.circular(AppRadii.sm),
                            ),
                            child: const Icon(
                              Icons.point_of_sale_rounded,
                              size: 20,
                              color: DesignTokens.accent,
                            ),
                          ),
                          const SizedBox(width: AppSpacing.md),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  e.label,
                                  style: text.titleMedium,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                                Text(
                                  TimeOfDay.fromDateTime(e.at).format(context),
                                  style: text.bodySmall,
                                ),
                              ],
                            ),
                          ),
                          Text(
                            formatMoney(e.totalMinor, e.currency),
                            // R19.6 : montant en marine (contraste AA) sur fond
                            // blanc ; le vert « succès » échoue en texte (2.64:1).
                            style: text.titleMedium?.copyWith(
                              color: DesignTokens.textPrimary,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
        ],
      ),
    );
  }
}
