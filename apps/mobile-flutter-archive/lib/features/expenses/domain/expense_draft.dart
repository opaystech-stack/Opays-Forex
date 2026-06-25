import 'package:freezed_annotation/freezed_annotation.dart';

import '../../../domain/money.dart';
import '../../voice_sale/domain/sale_draft.dart' show $DraftFieldCopyWith, DraftField;
import 'expense_category.dart';

part 'expense_draft.freezed.dart';

/// ExpenseDraft — Brouillon_Depense **immuable** et **en mémoire uniquement**
/// (Requirements 2.7, 3.x).
///
/// Représente une Depense non confirmée issue d'un des trois modes de saisie
/// (vocal, OCR d'un Recu, formulaire tactile). Conformément à R2.7, il n'est
/// **jamais persisté** tant que le Commercant ne l'a pas explicitement confirmé.
///
/// Réutilise le [DraftField] générique de `mobile-voice-first-ui` : chaque champ
/// peut être `present` ou `missing` (« à compléter »), afin que la
/// Popup_Confirmation signale précisément les champs absents (R2.8, R3.5) sans
/// bloquer le flux. Aucune logique monétaire dupliquée : le montant reste un
/// entier d'unités mineures associé à une [Currency] (cf. [Money]).
@freezed
class ExpenseDraft with _$ExpenseDraft {
  /// Construit un Brouillon_Depense.
  const factory ExpenseDraft({
    /// Montant en unités mineures de [currency] (R2.2, R3.2).
    /// `missing` ⇒ « à compléter » (R3.5).
    required DraftField<int> amountMinor,

    /// Devise du brouillon (porte le nombre de décimales pour l'affichage).
    /// Par défaut la devise du magasin lors d'un pré-remplissage OCR (R3.2).
    required Currency currency,

    /// Catégorie détectée (vocal) ou choisie. `missing` ⇒ « à compléter »
    /// (R2.8).
    required DraftField<ExpenseCategory> category,

    /// Description libre (tronquée à 280 caractères par l'`ExpenseValidator`).
    required DraftField<String> description,

    /// Fournisseur éventuel — extrait du Recu par OCR (R3.2) ou dicté.
    /// Reporté dans la description tronquée par l'`ExpenseOcrMapper`.
    required DraftField<String> supplier,

    /// Texte source de la dictée OCR/vocale (traçabilité ; non persisté — R2.7).
    @Default('') String rawTranscript,
  }) = _ExpenseDraft;

  const ExpenseDraft._();

  /// `true` lorsque le montant et la catégorie sont renseignés (champs requis
  /// minimaux pour confirmer une Depense).
  bool get isComplete => amountMinor.isPresent && category.isPresent;

  /// Clés canoniques des champs « à compléter » (R2.8, R3.5). L'ensemble
  /// retourné est exactement celui des champs `missing` du brouillon.
  List<String> get missingFields => [
        if (amountMinor.isMissing) 'amountMinor',
        if (category.isMissing) 'category',
        if (description.isMissing) 'description',
        if (supplier.isMissing) 'supplier',
      ];
}
