import 'sale_draft.dart';

/// DraftValidator — évaluation **pure** de la complétude d'un [SaleDraft] et de
/// la liste des champs restant « à compléter » (Requirement 4.7).
///
/// ## Rôle
/// La Popup_Confirmation doit signaler visuellement chaque champ non renseigné
/// du Brouillon_Vente comme « à compléter » (R4.7). Ce validateur fournit la
/// vérité unique sur ces champs, en **déléguant** à [SaleDraft.isComplete] et
/// [SaleDraft.missingFields] — aucune logique de complétude n'est dupliquée.
/// Ainsi, l'ensemble signalé par le validateur est, par construction, exactement
/// l'ensemble des champs `missing` du brouillon (Property 9 du design).
///
/// La logique est totalement déterministe et sans effet de bord : elle ne lit ni
/// n'écrit aucun état, ce qui la rend directement testable par propriétés.
class DraftValidator {
  /// Construit un validateur (sans état, donc `const`).
  const DraftValidator();

  /// Clés canoniques des champs renseignables d'un [SaleDraft].
  static const String fieldProductName = 'productName';
  static const String fieldQuantity = 'quantity';
  static const String fieldUnitPrice = 'unitPriceMinor';

  /// Libellés français des champs, pour l'affichage « à compléter » (R4.7).
  static const Map<String, String> fieldLabels = {
    fieldProductName: 'Nom du produit',
    fieldQuantity: 'Quantité',
    fieldUnitPrice: 'Prix unitaire',
  };

  /// `true` si tous les champs dictés (produit, quantité, prix unitaire) sont
  /// renseignés. Délègue à [SaleDraft.isComplete].
  bool isComplete(SaleDraft draft) => draft.isComplete;

  /// Clés canoniques des champs « à compléter » — exactement les champs `missing`
  /// du [draft]. Délègue à [SaleDraft.missingFields] (aucune duplication).
  List<String> fieldsToComplete(SaleDraft draft) => draft.missingFields;

  /// Libellés français des champs « à compléter », dans l'ordre canonique
  /// (produit, quantité, prix unitaire), prêts à l'affichage.
  List<String> labelsToComplete(SaleDraft draft) => [
        for (final field in draft.missingFields)
          fieldLabels[field] ?? field,
      ];

  /// Évalue [draft] et renvoie un résultat structuré combinant complétude et
  /// champs à compléter.
  DraftValidationResult validate(SaleDraft draft) => DraftValidationResult(
        isComplete: draft.isComplete,
        fieldsToComplete: draft.missingFields,
        labelsToComplete: labelsToComplete(draft),
      );
}

/// DraftValidationResult — résultat **immuable** de la validation d'un
/// [SaleDraft].
class DraftValidationResult {
  /// Construit un résultat de validation.
  const DraftValidationResult({
    required this.isComplete,
    required this.fieldsToComplete,
    required this.labelsToComplete,
  });

  /// `true` si aucun champ n'est « à compléter ».
  final bool isComplete;

  /// Clés canoniques des champs non renseignés (R4.7).
  final List<String> fieldsToComplete;

  /// Libellés français correspondants, dans le même ordre.
  final List<String> labelsToComplete;
}
