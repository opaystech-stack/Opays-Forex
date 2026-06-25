import 'package:flutter/material.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/theme/voice_first_theme.dart';

/// Élément immuable affiché par la [CatalogueListView].
///
/// Modèle de présentation **minimal** et autonome : cette spec voice-first est
/// purement UI (aucun réseau, aucun repository — cf. design, périmètre R10.3).
/// Un élément porte un [label] principal (produit ou résultat de recherche), un
/// [trailing] optionnel (p. ex. prix formaté ou quantité) et un rappel [onTap]
/// optionnel rendant l'élément interactif.
@immutable
class CatalogueListItem {
  const CatalogueListItem({
    required this.label,
    this.trailing,
    this.onTap,
  });

  /// Libellé principal de l'élément (affiché ≥ 18 sp — Requirement 7.2).
  final String label;

  /// Texte secondaire optionnel aligné à droite (prix, quantité…).
  final String? trailing;

  /// Action déclenchée au tap. `null` => élément non interactif.
  final VoidCallback? onTap;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CatalogueListItem &&
          runtimeType == other.runtimeType &&
          label == other.label &&
          trailing == other.trailing &&
          onTap == other.onTap;

  @override
  int get hashCode => Object.hash(label, trailing, onTap);
}

/// Liste_Catalogue voice-first — liste aérée, gros caractères, grandes cibles
/// tactiles (Requirement 7), habillée par la charte teal du Theme_App
/// (Requirement 8.3, tokens [VoiceFirstColors]/[VoiceFirstDimensions]).
///
/// Garanties de présentation :
/// * **R7.1** — chaque élément interactif expose une Cible_Tactile d'au moins
///   `48×48 dp` ([VoiceFirstDimensions.minTouchTargetDp]).
/// * **R7.2** — le libellé principal est rendu à au moins `18 sp`
///   ([VoiceFirstDimensions.listLabelSp]).
/// * **R7.3** — au plus six éléments ([VoiceFirstDimensions.maxVisibleListItems])
///   sont visibles simultanément en portrait : la hauteur du viewport est
///   bornée et la liste défile au-delà.
/// * **R7.5** — quand la liste chargée est vide, un état vide **explicite en
///   français** est affiché plutôt qu'une liste blanche.
/// * **R8.3** — couleurs teal du Theme_App appliquées (fond
///   [DesignTokens.voicePrimary], texte [DesignTokens.onVoicePrimary]).
///
/// Composant **autonome** : il ne dépend d'aucune source de données externe et
/// reçoit directement la liste d'éléments d'affichage à présenter.
class CatalogueListView extends StatelessWidget {
  const CatalogueListView({
    required this.items,
    this.emptyStateLabel = 'Aucun article pour le moment',
    super.key,
  });

  /// Éléments à afficher. Une liste vide déclenche l'état vide (R7.5).
  final List<CatalogueListItem> items;

  /// Message d'état vide en français (R7.5).
  final String emptyStateLabel;

  /// Hauteur fixe d'un élément (≥ 48 dp pour la Cible_Tactile — R7.1), avec une
  /// marge confortable pour la lisibilité « aérée ».
  static const double itemExtentDp = 64;

  @override
  Widget build(BuildContext context) {
    if (items.isEmpty) {
      return _EmptyState(label: emptyStateLabel);
    }

    // R7.3 : borne le viewport à au plus six éléments visibles ; au-delà, la
    // liste défile. En deçà, la hauteur s'ajuste au nombre réel d'éléments.
    final visibleCount = items.length < VoiceFirstDimensions.maxVisibleListItems
        ? items.length
        : VoiceFirstDimensions.maxVisibleListItems;
    final maxHeight = visibleCount * itemExtentDp;

    return ColoredBox(
      color: DesignTokens.voicePrimary,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: maxHeight),
        child: ListView.builder(
          key: const Key('catalogue_list'),
          shrinkWrap: true,
          itemExtent: itemExtentDp,
          itemCount: items.length,
          itemBuilder: (context, index) =>
              _CatalogueTile(item: items[index]),
        ),
      ),
    );
  }
}

/// Tuile d'un élément de catalogue : libellé ≥ 18 sp (R7.2), zone tactile
/// ≥ 48×48 dp (R7.1), habillage teal (R8.3).
class _CatalogueTile extends StatelessWidget {
  const _CatalogueTile({required this.item});

  final CatalogueListItem item;

  @override
  Widget build(BuildContext context) {
    final row = Padding(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
      child: Row(
        children: [
          Expanded(
            child: Text(
              item.label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                color: DesignTokens.onVoicePrimary,
                fontSize: VoiceFirstDimensions.listLabelSp,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          if (item.trailing != null) ...[
            const SizedBox(width: AppSpacing.md),
            Text(
              item.trailing!,
              style: const TextStyle(
                color: DesignTokens.onVoicePrimaryMuted,
                fontSize: VoiceFirstDimensions.listLabelSp,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
        ],
      ),
    );

    // R7.1 : la Cible_Tactile couvre toute la tuile (≥ 48×48 dp garanti par
    // `itemExtentDp` = 64 dp en hauteur et la largeur pleine de la liste).
    return Material(
      type: MaterialType.transparency,
      child: InkWell(
        onTap: item.onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(
            minHeight: VoiceFirstDimensions.minTouchTargetDp,
            minWidth: VoiceFirstDimensions.minTouchTargetDp,
          ),
          child: Center(child: row),
        ),
      ),
    );
  }
}

/// État vide explicite en français (R7.5) — jamais une liste blanche.
class _EmptyState extends StatelessWidget {
  const _EmptyState({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: DesignTokens.voicePrimary,
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.xl),
          child: Column(
            key: const Key('catalogue_empty_state'),
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(
                Icons.inventory_2_outlined,
                size: 48,
                color: DesignTokens.voiceAccent,
              ),
              const SizedBox(height: AppSpacing.md),
              Text(
                label,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: DesignTokens.onVoicePrimary,
                  fontSize: VoiceFirstDimensions.listLabelSp,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
