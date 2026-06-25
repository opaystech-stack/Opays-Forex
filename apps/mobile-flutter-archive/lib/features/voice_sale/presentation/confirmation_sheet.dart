import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/voice_first_theme.dart';
import '../../../domain/money.dart';
import '../application/voice_first_controller.dart';
import '../domain/sale_draft.dart';
import 'correction_stt_controls.dart';

/// Libellé affiché (et énoncé) pour un champ non renseigné du récapitulatif
/// (R4.7). Aligné sur le libellé vocal de `buildSaleSummarySpeech`.
const String kSummaryMissingLabel = 'à compléter';

/// Libellé signalant un produit non résolu, affiché **sans bloquer** le flux
/// (R10.2). Le récapitulatif reste présenté avec le nom prononcé.
const String kProductUnresolvedLabel = 'produit non résolu';

/// SummaryField — un champ **rendu** du récapitulatif : son libellé français,
/// sa valeur affichable et son état « à compléter » (R4.7).
///
/// Type immuable et pur (aucune dépendance Flutter) : il décrit *ce qui est
/// affiché* sans dépendre du widget, ce qui le rend directement vérifiable par
/// les tests (Property 8, R4.2 ; signalement des champs manquants, R4.7).
@immutable
class SummaryField {
  /// Construit un champ de récapitulatif.
  const SummaryField({
    required this.key,
    required this.label,
    required this.value,
    required this.isMissing,
  });

  /// Clé canonique du champ (`productName`, `quantity`, `unitPriceMinor`,
  /// `totalMinor`) — cohérente avec [SaleDraft.missingFields].
  final String key;

  /// Libellé français affiché devant la valeur (ex. « Produit »).
  final String label;

  /// Valeur affichable : valeur formatée si renseignée, sinon
  /// [kSummaryMissingLabel] (« à compléter », R4.7).
  final String value;

  /// `true` lorsque le champ source est non renseigné (`DraftField.missing`).
  final bool isMissing;
}

/// SaleSummaryContent — contenu **rendu** de la Popup_Confirmation, dérivé d'un
/// [SaleDraft] par une fonction pure ([buildSaleSummaryContent]).
///
/// Sépare le *quoi afficher* (ce modèle, testable) du *comment afficher*
/// ([ConfirmationSheet]). Couvre R4.2 (produit, quantité, prix unitaire, total),
/// R4.7 (champs « à compléter ») et R10.2 (produit non résolu non bloquant).
@immutable
class SaleSummaryContent {
  /// Construit le contenu rendu du récapitulatif.
  const SaleSummaryContent({
    required this.product,
    required this.quantity,
    required this.unitPrice,
    required this.total,
    required this.productResolved,
  });

  /// Champ « Produit » (R4.2).
  final SummaryField product;

  /// Champ « Quantité » (R4.2).
  final SummaryField quantity;

  /// Champ « Prix unitaire » (R4.2).
  final SummaryField unitPrice;

  /// Champ « Total » (R4.2) — rendu dans une police plus grande (R4.6).
  final SummaryField total;

  /// `false` ⇒ le produit dicté n'a pas été résolu : affiché « non résolu »
  /// sans interrompre le flux (R10.2).
  final bool productResolved;

  /// Champs ordonnés du récapitulatif **hors** total (produit, quantité, prix
  /// unitaire), dans l'ordre d'affichage.
  List<SummaryField> get fields => [product, quantity, unitPrice];

  /// Clés des champs signalés « à compléter » — exactement l'ensemble des
  /// champs `missing` (R4.7).
  List<String> get missingFieldKeys => [
        for (final f in fields)
          if (f.isMissing) f.key,
        if (total.isMissing) total.key,
      ];
}

/// Construit, de façon **pure** (déterministe, sans effet de bord), le contenu
/// rendu du récapitulatif à partir d'un [SaleDraft].
///
/// Chaque champ renseigné reflète la valeur dictée (nom de produit, quantité,
/// prix unitaire formaté, total formaté) ; chaque champ non renseigné porte le
/// libellé [kSummaryMissingLabel] et `isMissing == true` (R4.2, R4.7). Les
/// montants sont formatés via [formatMoney] (réutilisation de la logique
/// monétaire partagée — aucune duplication). Le total est dérivé de
/// [SaleDraft.totalMinor].
///
/// Pièce réutilisable de la Property 8 (R4.2) et du signalement des champs
/// manquants (R4.7) : utilisable tant par [ConfirmationSheet] que par les tests.
SaleSummaryContent buildSaleSummaryContent(SaleDraft draft) {
  final productName = draft.productName;
  final quantity = draft.quantity;
  final unitPrice = draft.unitPriceMinor;
  final total = draft.totalMinor;

  return SaleSummaryContent(
    product: SummaryField(
      key: 'productName',
      label: 'Produit',
      value: productName.isPresent
          ? productName.valueOrNull!
          : kSummaryMissingLabel,
      isMissing: productName.isMissing,
    ),
    quantity: SummaryField(
      key: 'quantity',
      label: 'Quantité',
      value:
          quantity.isPresent ? '${quantity.valueOrNull}' : kSummaryMissingLabel,
      isMissing: quantity.isMissing,
    ),
    unitPrice: SummaryField(
      key: 'unitPriceMinor',
      label: 'Prix unitaire',
      value: unitPrice.isPresent
          ? formatMoney(unitPrice.valueOrNull!, draft.currency)
          : kSummaryMissingLabel,
      isMissing: unitPrice.isMissing,
    ),
    total: SummaryField(
      key: 'totalMinor',
      label: 'Total',
      value: total.isPresent
          ? formatMoney(total.valueOrNull!, draft.currency)
          : kSummaryMissingLabel,
      isMissing: total.isMissing,
    ),
    productResolved: draft.productResolved,
  );
}

/// ConfirmationSheet — Popup_Confirmation voice-first (Requirements 4, 5, 6).
///
/// > Coexistence : fichier et classe **distincts** de
/// > `confirmation_dialog.dart` (`ConfirmationDialogContent`, suite marchand /
/// > POS). Cette surface-ci se branche sur le [voiceFirstControllerProvider] et
/// > le [SaleDraft] (`DraftField`) de cette spec, et applique le
/// > [VoiceFirstTheme] teal.
///
/// Bottom-sheet modal affichant le récapitulatif du Brouillon_Vente courant :
/// produit, quantité, prix unitaire et total (R4.2), avec le total dans une
/// police plus grande que les autres champs (R4.6, [VoiceFirstDimensions]).
/// Les champs non renseignés sont signalés « à compléter » (R4.7) et un produit
/// non résolu est marqué sans bloquer le flux (R10.2).
///
/// Au montage, la relecture vocale du récapitulatif est déclenchée (R5.1/5.2) ;
/// un contrôle de relecture reste **toujours présent**, même si la synthèse
/// vocale est indisponible (R5.4/5.5). Les boutons Confirmer / Annuler /
/// Corriger (cible tactile ≥ 48 dp, R4.3) délèguent aux actions équivalentes du
/// contrôleur, disponibles en parallèle de la reconnaissance vocale (R6.1).
class ConfirmationSheet extends ConsumerStatefulWidget {
  /// Construit la Popup_Confirmation voice-first.
  const ConfirmationSheet({super.key});

  /// Affiche la [ConfirmationSheet] en bottom-sheet modal et renvoie quand elle
  /// est fermée. Le thème teal voice-first est appliqué localement (R8.3).
  static Future<void> show(BuildContext context) {
    return showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: DesignTokens.voiceSurface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => const ConfirmationSheet(),
    );
  }

  @override
  ConsumerState<ConfirmationSheet> createState() => _ConfirmationSheetState();
}

class _ConfirmationSheetState extends ConsumerState<ConfirmationSheet> {
  @override
  void initState() {
    super.initState();
    // Relecture TTS au montage (R5.1/5.2). Différée après la 1re frame pour ne
    // pas muter l'état pendant la construction ; dégrade gracieusement si la
    // synthèse est indisponible (R5.5).
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      ref.read(voiceFirstControllerProvider.notifier).replaySummary();
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(voiceFirstControllerProvider);
    final draft = state.draft;

    // Sans brouillon, rien à confirmer (sécurité : la popup ne devrait pas être
    // ouverte dans ce cas).
    if (draft == null) {
      return const SizedBox.shrink(key: Key('confirmation_sheet_empty'));
    }

    final content = buildSaleSummaryContent(draft);

    return SafeArea(
      key: const Key('confirmation_sheet'),
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(
          20,
          20,
          20,
          20 + MediaQuery.of(context).viewInsets.bottom,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'Récapitulatif de la vente',
              style: TextStyle(
                color: DesignTokens.onVoicePrimary,
                fontSize: 22,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 16),
            if (!content.productResolved)
              const Padding(
                padding: EdgeInsets.only(bottom: 12),
                child: _UnresolvedProductBanner(),
              ),
            // Champs (produit, quantité, prix unitaire) + Correction_STT (R19).
            for (final field in content.fields) ...[
              if (VoiceFirstController.correctableFieldKeys
                  .contains(field.key)) ...[
                Row(
                  children: [
                    Expanded(child: _SummaryFieldRow(field: field)),
                    const SizedBox(width: 8),
                    CorrectionSttRedictateButton(fieldKey: field.key),
                  ],
                ),
                CorrectionSttSuggestions(fieldKey: field.key),
              ] else
                _SummaryFieldRow(field: field),
            ],
            const SizedBox(height: 8),
            const Divider(color: DesignTokens.onVoicePrimaryMuted, height: 24),
            // Total — police plus grande que les autres champs (R4.6).
            _TotalRow(field: content.total),
            const SizedBox(height: 16),
            if (state.awaitingCorrectionConfirmation)
              const Padding(
                padding: EdgeInsets.only(bottom: 12),
                child: _CorrectionConfirmationBanner(),
              ),
            _ReplayControl(ttsUnavailable: state.ttsUnavailable),
            const SizedBox(height: 16),
            _ActionButtons(
              onConfirm: () =>
                  ref.read(voiceFirstControllerProvider.notifier).confirm(),
              onCancel: () =>
                  ref.read(voiceFirstControllerProvider.notifier).cancel(),
              onCorrect: () =>
                  ref.read(voiceFirstControllerProvider.notifier).correct(),
            ),
          ],
        ),
      ),
    );
  }
}

/// Bandeau signalant un produit non résolu — informatif et **non bloquant**
/// (R10.2).
class _UnresolvedProductBanner extends StatelessWidget {
  const _UnresolvedProductBanner();

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const Key('unresolved_product_banner'),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: DesignTokens.voiceAccent.withValues(alpha: 0.18),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(
          color: DesignTokens.voiceAccent.withValues(alpha: 0.5),
        ),
      ),
      child: const Row(
        children: [
          Icon(
            Icons.help_outline,
            color: DesignTokens.onVoicePrimary,
            size: 22,
          ),
          SizedBox(width: 8),
          Expanded(
            child: Text(
              'Produit non résolu : vous pourrez l’associer plus tard.',
              style: TextStyle(
                color: DesignTokens.onVoicePrimary,
                fontSize: 14,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Bandeau exigeant une **confirmation explicite** après une `Correction_STT`
/// (R19.7) : rappelle que le brouillon corrigé n'est pas encore validé.
class _CorrectionConfirmationBanner extends StatelessWidget {
  const _CorrectionConfirmationBanner();

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const Key('correction_confirmation_banner'),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: DesignTokens.voiceAccent.withValues(alpha: 0.18),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(
          color: DesignTokens.voiceAccent.withValues(alpha: 0.5),
        ),
      ),
      child: const Row(
        children: [
          Icon(
            Icons.check_circle_outline,
            color: DesignTokens.onVoicePrimary,
            size: 22,
          ),
          SizedBox(width: 8),
          Expanded(
            child: Text(
              VoiceFirstController.correctionConfirmationMessage,
              style: TextStyle(
                color: DesignTokens.onVoicePrimary,
                fontSize: 14,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Ligne d'un champ standard du récapitulatif (produit, quantité, prix
/// unitaire). Les champs « à compléter » sont signalés visuellement (R4.7).
class _SummaryFieldRow extends StatelessWidget {
  const _SummaryFieldRow({required this.field});

  final SummaryField field;

  @override
  Widget build(BuildContext context) {
    final valueColor = field.isMissing
        ? DesignTokens.voiceAccent
        : DesignTokens.onVoicePrimary;
    return Padding(
      key: Key('summary_field_${field.key}'),
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            flex: 2,
            child: Text(
              field.label,
              style: const TextStyle(
                color: DesignTokens.onVoicePrimaryMuted,
                fontSize: VoiceFirstDimensions.summaryFieldSp,
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            flex: 3,
            child: Text(
              field.value,
              key: Key('summary_value_${field.key}'),
              textAlign: TextAlign.end,
              style: TextStyle(
                color: valueColor,
                fontSize: VoiceFirstDimensions.summaryFieldSp,
                fontWeight: FontWeight.w600,
                fontStyle:
                    field.isMissing ? FontStyle.italic : FontStyle.normal,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Ligne du montant total — police strictement plus grande que les autres
/// champs (R4.6 : [VoiceFirstDimensions.summaryTotalSp] >
/// [VoiceFirstDimensions.summaryFieldSp]).
class _TotalRow extends StatelessWidget {
  const _TotalRow({required this.field});

  final SummaryField field;

  @override
  Widget build(BuildContext context) {
    final valueColor = field.isMissing
        ? DesignTokens.voiceAccent
        : DesignTokens.onVoicePrimary;
    return Row(
      key: const Key('summary_field_totalMinor'),
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        const Expanded(
          child: Text(
            'Total',
            style: TextStyle(
              color: DesignTokens.onVoicePrimary,
              fontSize: VoiceFirstDimensions.summaryFieldSp,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
        const SizedBox(width: 12),
        Text(
          field.value,
          key: const Key('summary_value_totalMinor'),
          textAlign: TextAlign.end,
          style: TextStyle(
            color: valueColor,
            fontSize: VoiceFirstDimensions.summaryTotalSp,
            fontWeight: FontWeight.w800,
            fontStyle: field.isMissing ? FontStyle.italic : FontStyle.normal,
          ),
        ),
      ],
    );
  }
}

/// Contrôle de relecture vocale — **toujours présent**, y compris lorsque la
/// synthèse vocale est indisponible (R5.4/5.5). En cas d'indisponibilité, un
/// indice français est affiché ; le bouton reste actif (relecture inopérante
/// mais non bloquante).
class _ReplayControl extends ConsumerWidget {
  const _ReplayControl({required this.ttsUnavailable});

  final bool ttsUnavailable;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ConstrainedBox(
          constraints: const BoxConstraints(
            minHeight: VoiceFirstDimensions.minTouchTargetDp,
          ),
          child: OutlinedButton.icon(
            key: const Key('replay_button'),
            onPressed: () =>
                ref.read(voiceFirstControllerProvider.notifier).replaySummary(),
            style: OutlinedButton.styleFrom(
              foregroundColor: DesignTokens.onVoicePrimary,
              side: const BorderSide(color: DesignTokens.onVoicePrimaryMuted),
              minimumSize:
                  const Size.fromHeight(VoiceFirstDimensions.minTouchTargetDp),
            ),
            icon: const Icon(Icons.volume_up_rounded),
            label: const Text('Réécouter'),
          ),
        ),
        if (ttsUnavailable)
          const Padding(
            padding: EdgeInsets.only(top: 6),
            child: Text(
              'La relecture vocale n’est pas disponible sur cet appareil.',
              key: Key('tts_unavailable_hint'),
              style: TextStyle(
                color: DesignTokens.onVoicePrimaryMuted,
                fontSize: 13,
              ),
            ),
          ),
      ],
    );
  }
}

/// Boutons d'action de la Popup_Confirmation : Annuler, Corriger, Confirmer.
/// Chacun expose une cible tactile ≥ 48 dp (R4.3) et délègue à l'action
/// équivalente du contrôleur, disponible en parallèle de la voix (R6.1).
class _ActionButtons extends StatelessWidget {
  const _ActionButtons({
    required this.onConfirm,
    required this.onCancel,
    required this.onCorrect,
  });

  final VoidCallback onConfirm;
  final VoidCallback onCancel;
  final VoidCallback onCorrect;

  @override
  Widget build(BuildContext context) {
    const minHeight = VoiceFirstDimensions.minTouchTargetDp;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ConstrainedBox(
          constraints: const BoxConstraints(minHeight: minHeight),
          child: FilledButton(
            key: const Key('confirm_button'),
            onPressed: onConfirm,
            style: FilledButton.styleFrom(
              backgroundColor: DesignTokens.voiceAccent,
              foregroundColor: DesignTokens.onVoiceAccent,
              minimumSize: const Size.fromHeight(minHeight),
            ),
            child: const Text(
              'Confirmer',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
            ),
          ),
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: minHeight),
                child: OutlinedButton(
                  key: const Key('cancel_button'),
                  onPressed: onCancel,
                  style: OutlinedButton.styleFrom(
                    foregroundColor: DesignTokens.onVoicePrimary,
                    side:
                        const BorderSide(color: DesignTokens.onVoicePrimaryMuted),
                    minimumSize: const Size.fromHeight(minHeight),
                  ),
                  child: const Text(
                    'Annuler',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                  ),
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: minHeight),
                child: OutlinedButton(
                  key: const Key('correct_button'),
                  onPressed: onCorrect,
                  style: OutlinedButton.styleFrom(
                    foregroundColor: DesignTokens.onVoicePrimary,
                    side:
                        const BorderSide(color: DesignTokens.onVoicePrimaryMuted),
                    minimumSize: const Size.fromHeight(minHeight),
                  ),
                  child: const Text(
                    'Corriger',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                  ),
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }
}
