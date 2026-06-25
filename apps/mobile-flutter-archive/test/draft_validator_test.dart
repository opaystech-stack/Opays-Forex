import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/voice_sale/domain/draft_validator.dart';
import 'package:opaysbiz/features/voice_sale/domain/sale_draft.dart';

SaleDraft _draft({
  DraftField<String> productName = const DraftField.present('robe'),
  DraftField<int> quantity = const DraftField.present(2),
  DraftField<int> unitPriceMinor = const DraftField.present(5000),
}) {
  return SaleDraft(
    productName: productName,
    quantity: quantity,
    unitPriceMinor: unitPriceMinor,
    currency: Currency.cdf,
    rawTranscript: 'test',
  );
}

void main() {
  const validator = DraftValidator();

  test('brouillon complet => isComplete, aucun champ à compléter', () {
    final draft = _draft();

    expect(validator.isComplete(draft), isTrue);
    expect(validator.fieldsToComplete(draft), isEmpty);
    expect(validator.labelsToComplete(draft), isEmpty);
  });

  test('quantité manquante => signalée « à compléter »', () {
    final draft = _draft(quantity: const DraftField.missing());

    expect(validator.isComplete(draft), isFalse);
    expect(validator.fieldsToComplete(draft), [DraftValidator.fieldQuantity]);
    expect(validator.labelsToComplete(draft), ['Quantité']);
  });

  test('tous les champs manquants => ordre canonique produit/quantité/prix', () {
    final draft = _draft(
      productName: const DraftField.missing(),
      quantity: const DraftField.missing(),
      unitPriceMinor: const DraftField.missing(),
    );

    expect(validator.fieldsToComplete(draft), [
      DraftValidator.fieldProductName,
      DraftValidator.fieldQuantity,
      DraftValidator.fieldUnitPrice,
    ]);
    expect(
      validator.labelsToComplete(draft),
      ['Nom du produit', 'Quantité', 'Prix unitaire'],
    );
  });

  test('le validateur renvoie exactement les champs missing du brouillon (Property 9)', () {
    final draft = _draft(unitPriceMinor: const DraftField.missing());

    // Délégation pure : aucune divergence avec SaleDraft.missingFields.
    expect(validator.fieldsToComplete(draft), draft.missingFields);
    expect(
      validator.isComplete(draft),
      draft.isComplete,
    );
  });

  test('validate() agrège complétude + champs + libellés', () {
    final result =
        validator.validate(_draft(productName: const DraftField.missing()));

    expect(result.isComplete, isFalse);
    expect(result.fieldsToComplete, [DraftValidator.fieldProductName]);
    expect(result.labelsToComplete, ['Nom du produit']);
  });
}
