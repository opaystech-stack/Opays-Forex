import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/voice_first_theme.dart';
import '../application/stock_feed_review_controller.dart';
import '../domain/brouillon_alimentation.dart';
import '../domain/extracted_item.dart';
import '../domain/match_candidate.dart';

/// Nom de route logique de l'écran de révision OCR.
///
/// Le câblage effectif de la route est consolidé par la tâche 11.1 (router
/// partagé) : on n'expose ici qu'une **constante de nom** pour éviter tout
/// conflit d'édition concurrente sur le router.
const String stockFeedReviewRouteName = '/intelligence/stock-feed/review';

/// StockFeedReviewScreen — écran de révision des Article_Extrait avant
/// validation en Mouvement_Stock_IN (R11.1–R11.4, R17.1, R17.2).
///
/// Affiche chaque [ExtractedItem] du [BrouillonAlimentation] de façon
/// **éditable** (libellé, quantité, coût unitaire `unitCostMinor`), propose des
/// candidats de Fuzzy_Match issus du Catalogue de la Boutique_Active (R11.2)
/// dont l'acceptation rattache l'article au produit existant (R11.3), et
/// **bloque** la validation tant qu'un coût unitaire manque (R11.4).
///
/// Charte teal `VoiceFirstColors` (R17.1), cibles tactiles ≥ 48 dp (R17.2) et
/// libellés en français (R17.5).
class StockFeedReviewScreen extends ConsumerStatefulWidget {
  const StockFeedReviewScreen({required this.draft, super.key});

  /// Brouillon initial à réviser (issu de l'OCR mobile, tâche 9.1).
  final BrouillonAlimentation draft;

  @override
  ConsumerState<StockFeedReviewScreen> createState() =>
      _StockFeedReviewScreenState();
}

class _StockFeedReviewScreenState extends ConsumerState<StockFeedReviewScreen> {
  late final List<TextEditingController> _labelControllers;
  late final List<TextEditingController> _quantityControllers;
  late final List<TextEditingController> _costControllers;

  StockFeedReviewController get _controller =>
      ref.read(stockFeedReviewControllerProvider(widget.draft).notifier);

  @override
  void initState() {
    super.initState();
    final items = widget.draft.items;
    _labelControllers = [
      for (final item in items) TextEditingController(text: item.label),
    ];
    _quantityControllers = [
      for (final item in items)
        TextEditingController(text: item.quantity.toString()),
    ];
    _costControllers = [
      for (final item in items)
        TextEditingController(
          text: item.unitCost == null
              ? ''
              : item.unitCost!.amountMinor.toString(),
        ),
    ];
  }

  @override
  void dispose() {
    for (final c in _labelControllers) {
      c.dispose();
    }
    for (final c in _quantityControllers) {
      c.dispose();
    }
    for (final c in _costControllers) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(stockFeedReviewControllerProvider(widget.draft));

    // Affiche un retour de succès une fois la validation aboutie (R11.5).
    ref.listen(stockFeedReviewControllerProvider(widget.draft), (prev, next) {
      if (next.isCommitted && !(prev?.isCommitted ?? false)) {
        ScaffoldMessenger.of(context)
          ..clearSnackBars()
          ..showSnackBar(
            const SnackBar(
              content: Text('Stock alimenté : entrées enregistrées.'),
            ),
          );
      }
    });

    return Theme(
      data: VoiceFirstTheme.light,
      child: Scaffold(
        key: const Key('stock_feed_review_screen'),
        appBar: AppBar(
          backgroundColor: DesignTokens.voicePrimary,
          foregroundColor: DesignTokens.onVoicePrimary,
          title: const Text('Révision de la facture'),
        ),
        body: SafeArea(
          child: Column(
            children: [
              Expanded(
                child: ListView.builder(
                  key: const Key('review_items_list'),
                  padding: const EdgeInsets.all(16),
                  itemCount: state.draft.items.length,
                  itemBuilder: (context, index) => _ReviewItemCard(
                    index: index,
                    item: state.draft.items[index],
                    candidates: _controller.candidatesFor(index),
                    labelController: _labelControllers[index],
                    quantityController: _quantityControllers[index],
                    costController: _costControllers[index],
                    onLabelChanged: (value) =>
                        _controller.editLabel(index, value),
                    onQuantityChanged: (value) => _controller.editQuantity(
                      index,
                      int.tryParse(value.trim()) ?? 0,
                    ),
                    onCostChanged: (value) {
                      final minor = int.tryParse(value.trim());
                      if (minor == null) {
                        _controller.clearUnitCost(index);
                      } else {
                        _controller.setUnitCostMinor(index, minor);
                      }
                    },
                    onAcceptCandidate: (candidate) {
                      _controller.acceptCandidate(index, candidate);
                      _labelControllers[index].text = candidate.name;
                    },
                    onClearMatch: () => _controller.clearMatch(index),
                  ),
                ),
              ),
              _ValidationBar(
                state: state,
                onValidate: _controller.commit,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Carte éditable d'un Article_Extrait (R11.1) avec suggestions de Fuzzy_Match
/// (R11.2/R11.3).
class _ReviewItemCard extends StatelessWidget {
  const _ReviewItemCard({
    required this.index,
    required this.item,
    required this.candidates,
    required this.labelController,
    required this.quantityController,
    required this.costController,
    required this.onLabelChanged,
    required this.onQuantityChanged,
    required this.onCostChanged,
    required this.onAcceptCandidate,
    required this.onClearMatch,
  });

  final int index;
  final ExtractedItem item;
  final List<MatchCandidate> candidates;
  final TextEditingController labelController;
  final TextEditingController quantityController;
  final TextEditingController costController;
  final ValueChanged<String> onLabelChanged;
  final ValueChanged<String> onQuantityChanged;
  final ValueChanged<String> onCostChanged;
  final ValueChanged<MatchCandidate> onAcceptCandidate;
  final VoidCallback onClearMatch;

  @override
  Widget build(BuildContext context) {
    final missingCost = !item.hasUnitCost;
    return Card(
      key: Key('review_item_$index'),
      color: DesignTokens.voiceSurface,
      margin: const EdgeInsets.only(bottom: 16),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              key: Key('item_label_$index'),
              controller: labelController,
              onChanged: onLabelChanged,
              style: const TextStyle(color: DesignTokens.onVoicePrimary),
              decoration: _fieldDecoration('Nom du produit'),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    key: Key('item_quantity_$index'),
                    controller: quantityController,
                    onChanged: onQuantityChanged,
                    keyboardType: TextInputType.number,
                    inputFormatters: [
                      FilteringTextInputFormatter.digitsOnly,
                    ],
                    style: const TextStyle(color: DesignTokens.onVoicePrimary),
                    decoration: _fieldDecoration('Quantité'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: TextField(
                    key: Key('item_cost_$index'),
                    controller: costController,
                    onChanged: onCostChanged,
                    keyboardType: TextInputType.number,
                    inputFormatters: [
                      FilteringTextInputFormatter.digitsOnly,
                    ],
                    style: const TextStyle(color: DesignTokens.onVoicePrimary),
                    decoration: _fieldDecoration(
                      'Coût unitaire (unités mineures)',
                      errorText: missingCost ? 'Coût requis' : null,
                    ),
                  ),
                ),
              ],
            ),
            if (item.matchedProductId != null) ...[
              const SizedBox(height: 12),
              Row(
                children: [
                  const Icon(
                    Icons.link_rounded,
                    color: DesignTokens.voiceAccent,
                    size: 20,
                  ),
                  const SizedBox(width: 8),
                  const Expanded(
                    child: Text(
                      'Rattaché au produit du catalogue',
                      style: TextStyle(
                        color: DesignTokens.onVoicePrimaryMuted,
                      ),
                    ),
                  ),
                  TextButton(
                    key: Key('item_clear_match_$index'),
                    onPressed: onClearMatch,
                    style: TextButton.styleFrom(
                      minimumSize: const Size(
                        VoiceFirstDimensions.minTouchTargetDp,
                        VoiceFirstDimensions.minTouchTargetDp,
                      ),
                      foregroundColor: DesignTokens.onVoicePrimary,
                    ),
                    child: const Text('Détacher'),
                  ),
                ],
              ),
            ] else if (candidates.isNotEmpty) ...[
              const SizedBox(height: 12),
              const Text(
                'Produits proposés',
                style: TextStyle(
                  color: DesignTokens.onVoicePrimaryMuted,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final candidate in candidates)
                    _SuggestionChip(
                      key: Key('suggestion_${index}_${candidate.productId}'),
                      candidate: candidate,
                      onTap: () => onAcceptCandidate(candidate),
                    ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  InputDecoration _fieldDecoration(String label, {String? errorText}) {
    return InputDecoration(
      labelText: label,
      errorText: errorText,
      labelStyle: const TextStyle(color: DesignTokens.onVoicePrimaryMuted),
      enabledBorder: const OutlineInputBorder(
        borderSide: BorderSide(color: DesignTokens.onVoicePrimaryMuted),
      ),
      focusedBorder: const OutlineInputBorder(
        borderSide: BorderSide(color: DesignTokens.voiceAccent),
      ),
    );
  }
}

/// Pastille tactile (≥ 48 dp) proposant un produit du Catalogue à rattacher.
class _SuggestionChip extends StatelessWidget {
  const _SuggestionChip({
    required this.candidate,
    required this.onTap,
    super.key,
  });

  final MatchCandidate candidate;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return ConstrainedBox(
      constraints: const BoxConstraints(
        minHeight: VoiceFirstDimensions.minTouchTargetDp,
      ),
      child: ActionChip(
        backgroundColor: DesignTokens.voicePrimary,
        side: const BorderSide(color: DesignTokens.voiceAccent),
        avatar: const Icon(
          Icons.add_link_rounded,
          color: DesignTokens.voiceAccent,
          size: 18,
        ),
        label: Text(
          candidate.name,
          style: const TextStyle(color: DesignTokens.onVoicePrimary),
        ),
        onPressed: onTap,
      ),
    );
  }
}

/// Barre de validation : bouton bloqué tant qu'un coût manque (R11.4), avec
/// indice français explicatif.
class _ValidationBar extends StatelessWidget {
  const _ValidationBar({required this.state, required this.onValidate});

  final StockFeedReviewState state;
  final Future<bool> Function() onValidate;

  @override
  Widget build(BuildContext context) {
    final hint = state.validationHint;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      color: DesignTokens.voicePrimary,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (state.errorMessage != null) ...[
            Text(
              state.errorMessage!,
              key: const Key('review_error_message'),
              style: const TextStyle(color: Color(0xFFFFB4AB)),
            ),
            const SizedBox(height: 8),
          ],
          if (hint != null) ...[
            Text(
              hint,
              key: const Key('review_validation_hint'),
              style: const TextStyle(color: DesignTokens.onVoicePrimaryMuted),
            ),
            const SizedBox(height: 8),
          ],
          FilledButton(
            key: const Key('review_commit_button'),
            onPressed: state.canValidate ? onValidate : null,
            style: FilledButton.styleFrom(
              backgroundColor: DesignTokens.voiceAccent,
              foregroundColor: DesignTokens.onVoiceAccent,
              minimumSize: const Size(
                double.infinity,
                VoiceFirstDimensions.minTouchTargetDp,
              ),
            ),
            child: state.isCommitting
                ? const SizedBox(
                    height: 20,
                    width: 20,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Text('Valider l’entrée en stock'),
          ),
        ],
      ),
    );
  }
}
