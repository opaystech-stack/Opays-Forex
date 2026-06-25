import '../../../domain/money.dart';
import '../../voice_sale/domain/sale_draft.dart' show DraftField;
import 'expense_category.dart';
import 'expense_draft.dart';

/// ExpenseOcrMapper — mapping `Service_OCR` → `Brouillon_Depense` (domain pur,
/// Requirements 3.2, 3.5).
///
/// Transforme la sortie d'extraction d'un Recu (`{ amountMinor, supplier }`,
/// telle que produite par le Service_OCR via le Backend) en un [ExpenseDraft]
/// pré-rempli, **immuable** et **en mémoire uniquement** (R2.7) :
///
/// - le **montant** est porté en `Money` (entier d'unités mineures +
///   [Currency]) dans la **devise par défaut du magasin** (`defaultCurrency`,
///   R3.2) — aucune duplication de logique monétaire ;
/// - le **fournisseur** est reporté dans la `description`, **tronquée à 280
///   caractères** maximum (R3.2) ;
/// - la **catégorie** n'est jamais extraite d'un Recu : elle reste donc
///   `missing` (« à compléter ») dans le brouillon, à confirmer/compléter via
///   la Popup_Confirmation (R2.8) ;
/// - si **aucun montant** n'est extrait, le champ `amountMinor` reste `missing`
///   (« à compléter ») pour permettre la saisie manuelle (R3.5).
///
/// ## Donnée non fiable
/// La sortie OCR est traitée comme une **donnée non fiable** : `map` ne lève
/// jamais. Un montant absent (`null`) ou non strictement positif est normalisé
/// en champ `missing` (le montant valide 1..999 999 999 999 relève de
/// l'`ExpenseValidator`, jamais de ce mapper). Un fournisseur absent, vide ou
/// composé uniquement d'espaces produit des champs `supplier`/`description`
/// `missing` (aucune description vide reportée).
class ExpenseOcrMapper {
  const ExpenseOcrMapper();

  /// Longueur maximale de la `description` reportée depuis le fournisseur
  /// (R3.2). Alignée sur la borne de l'entité `Depense` (≤ 280 caractères).
  static const int maxDescriptionLength = 280;

  /// Construit un [ExpenseDraft] pré-rempli à partir de la sortie OCR.
  ///
  /// [amountMinor] : montant extrait en unités mineures (`null` ⇒ « à
  /// compléter », R3.5). [supplier] : fournisseur extrait (reporté dans la
  /// description tronquée à [maxDescriptionLength], R3.2). [defaultCurrency] :
  /// devise par défaut du magasin appliquée au montant (R3.2).
  ExpenseDraft map({
    required int? amountMinor,
    required String? supplier,
    required Currency defaultCurrency,
  }) {
    final amountField = (amountMinor != null && amountMinor > 0)
        ? DraftField<int>.present(amountMinor)
        : const DraftField<int>.missing();

    final trimmedSupplier = supplier?.trim() ?? '';
    final DraftField<String> supplierField;
    final DraftField<String> descriptionField;
    if (trimmedSupplier.isEmpty) {
      supplierField = const DraftField<String>.missing();
      descriptionField = const DraftField<String>.missing();
    } else {
      supplierField = DraftField<String>.present(trimmedSupplier);
      descriptionField =
          DraftField<String>.present(_truncate(trimmedSupplier));
    }

    return ExpenseDraft(
      amountMinor: amountField,
      currency: defaultCurrency,
      // La catégorie n'est jamais déduite d'un Recu (R2.8) : à compléter.
      category: const DraftField<ExpenseCategory>.missing(),
      description: descriptionField,
      supplier: supplierField,
    );
  }

  /// Tronque [value] à [maxDescriptionLength] caractères maximum (R3.2).
  String _truncate(String value) => value.length <= maxDescriptionLength
      ? value
      : value.substring(0, maxDescriptionLength);
}
