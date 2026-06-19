import 'package:flutter/material.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/animated_dialog.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/voice_mic_button.dart';
import '../../../domain/money.dart';
import 'confirmation_dialog.dart';

/// Écran d'accueil vocal (Voice Home).
///
/// Fond blanc épuré, grand bouton micro arrondi avec animation d'ondes au
/// centre, et carte arrondie d'historique des actions en bas. Tapoter le micro
/// démarre/arrête l'écoute ; à l'arrêt, une pop-up de confirmation animée
/// présente la commande dictée.
class VoiceHomeScreen extends StatefulWidget {
  const VoiceHomeScreen({super.key});

  @override
  State<VoiceHomeScreen> createState() => _VoiceHomeScreenState();
}

class _VoiceHomeScreenState extends State<VoiceHomeScreen> {
  bool _listening = false;
  final List<_HistoryEntry> _history = [];

  // Brouillon de démonstration (la reconnaissance vocale réelle est branchée
  // par la fonctionnalité voice-first ; ici on illustre l'expérience et les
  // animations sans dépendance réseau).
  static const _demoDraft = SaleDraftPreview(
    productName: 'Tissu wax (6 yards)',
    quantity: 3,
    unitPriceMinor: 2500,
    currency: Currency.usd,
  );

  Future<void> _onMicTap() async {
    if (!_listening) {
      setState(() => _listening = true);
      return;
    }
    // Fin de l'écoute → ouverture de la confirmation animée.
    setState(() => _listening = false);
    final confirmed = await showAnimatedDialog<bool>(
      context: context,
      builder: (_) => const ConfirmationDialogContent(draft: _demoDraft),
    );
    if (confirmed ?? false) {
      setState(() {
        _history.insert(
          0,
          _HistoryEntry(
            label: '${_demoDraft.quantity}× ${_demoDraft.productName}',
            amount: formatMoney(_demoDraft.totalMinor, _demoDraft.currency),
            at: TimeOfDay.now().format(context),
          ),
        );
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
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
                  child: VoiceMicButton(
                    listening: _listening,
                    onTap: _onMicTap,
                  ),
                ),
              ),
              _HistoryCard(entries: _history),
            ],
          ),
        ),
      ),
    );
  }
}

class _HistoryEntry {
  const _HistoryEntry({
    required this.label,
    required this.amount,
    required this.at,
  });

  final String label;
  final String amount;
  final String at;
}

class _HistoryCard extends StatelessWidget {
  const _HistoryCard({required this.entries});

  final List<_HistoryEntry> entries;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.history_rounded,
                  size: 20, color: AppColors.textSecondary),
              const SizedBox(width: AppSpacing.sm),
              Text('Historique des actions', style: text.titleMedium),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          if (entries.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
              child: Text(
                'Aucune action pour le moment.',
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
                              color: AppColors.surfaceMuted,
                              borderRadius:
                                  BorderRadius.circular(AppRadii.sm),
                            ),
                            child: const Icon(
                              Icons.point_of_sale_rounded,
                              size: 20,
                              color: AppColors.accent,
                            ),
                          ),
                          const SizedBox(width: AppSpacing.md),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(e.label,
                                    style: text.titleMedium,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis),
                                Text(e.at, style: text.bodySmall),
                              ],
                            ),
                          ),
                          Text(
                            e.amount,
                            style: text.titleMedium?.copyWith(
                              color: AppColors.success,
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
