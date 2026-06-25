import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/expenses/domain/expense_category.dart';
import 'package:opaysbiz/features/expenses/domain/expense_draft_builder.dart';

void main() {
  group('ExpenseDraftBuilder', () {
    final builder = ExpenseDraftBuilder();

    test('transcription vide ou blanche ne produit aucun brouillon', () {
      expect(builder.build(''), isNull);
      expect(builder.build('   '), isNull);
    });

    test("extrait montant, devise et catégorie d'une dépense dictée", () {
      final draft = builder.build("j'ai payé cinq dollars pour le transport");

      expect(draft, isNotNull);
      expect(draft!.currency, Currency.usd);
      // 5 USD -> 500 unités mineures (2 décimales).
      expect(draft.amountMinor.valueOrNull, 500);
      expect(draft.category.valueOrNull, ExpenseCategory.transport);
      expect(draft.rawTranscript, "j'ai payé cinq dollars pour le transport");
    });

    test('montant en chiffres avec devise francs (CDF)', () {
      final draft = builder.build('loyer deux cents francs');

      expect(draft, isNotNull);
      expect(draft!.currency, Currency.cdf);
      // 200 CDF -> 20000 unités mineures.
      expect(draft.amountMinor.valueOrNull, 20000);
      expect(draft.category.valueOrNull, ExpenseCategory.loyer);
    });

    test('nombre isolé sans devise utilise la devise par défaut (CDF)', () {
      final draft = builder.build('transport 5000');

      expect(draft, isNotNull);
      expect(draft!.currency, Currency.cdf);
      // 5000 majeur -> 500000 unités mineures (CDF, 2 décimales).
      expect(draft.amountMinor.valueOrNull, 500000);
      expect(draft.category.valueOrNull, ExpenseCategory.transport);
    });

    test('catégorie non reconnue reste « à compléter » (missing), pas divers',
        () {
      final draft = builder.build('cinq dollars');

      expect(draft, isNotNull);
      expect(draft!.amountMinor.valueOrNull, 500);
      expect(draft.category.isMissing, isTrue);
      expect(draft.missingFields, contains('category'));
    });

    test('mots-clés français couvrent chaque catégorie', () {
      expect(
        builder.build('facture electricite 1000 francs')!.category.valueOrNull,
        ExpenseCategory.electricite,
      );
      expect(
        builder.build('salaire employe 100 dollars')!.category.valueOrNull,
        ExpenseCategory.salaires,
      );
      expect(
        builder.build('achat marchandise 200 dollars')!.category.valueOrNull,
        ExpenseCategory.achatMarchandise,
      );
      expect(
        builder.build('taxi 10 dollars')!.category.valueOrNull,
        ExpenseCategory.transport,
      );
    });

    test('montant absent reste « à compléter » (missing)', () {
      final draft = builder.build('loyer du mois');

      expect(draft, isNotNull);
      expect(draft!.amountMinor.isMissing, isTrue);
      expect(draft.category.valueOrNull, ExpenseCategory.loyer);
      expect(draft.missingFields, contains('amountMinor'));
    });

    test('description et fournisseur ne sont pas extraits de la parole', () {
      final draft = builder.build('cinq dollars de transport');

      expect(draft!.description.isMissing, isTrue);
      expect(draft.supplier.isMissing, isTrue);
    });
  });
}
