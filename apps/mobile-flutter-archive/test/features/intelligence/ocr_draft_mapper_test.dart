import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/intelligence/data/ocr_draft_mapper.dart';
import 'package:opaysbiz/features/intelligence/domain/brouillon_alimentation.dart';

/// Tests unitaires (exemples + cas limites) du mapping OCR → Brouillon (R10.3,
/// R11.4, R11.6, R18.3) et de la désérialisation robuste du payload OCR.
void main() {
  const mapper = OcrDraftMapper();

  group('OcrDraftMapper.toDraft — exemples nominaux', () {
    test('construit un ExtractedItem par ligne (nom, quantité, coût)', () {
      final draft = mapper.toDraft(
        {
          'currency': 'CDF',
          'lines': [
            {'label': 'Robe', 'quantity': 3, 'unitPriceMinor': 1200},
            {'label': 'Perles', 'quantity': 10, 'unitPriceMinor': 500},
          ],
        },
        storeId: 'store-1',
        draftId: 'draft-1',
      );

      expect(draft.id, 'draft-1');
      expect(draft.storeId, 'store-1');
      expect(draft.source, StockFeedSource.mobile);
      expect(draft.items.length, 2);

      expect(draft.items[0].label, 'Robe');
      expect(draft.items[0].quantity, 3);
      expect(draft.items[0].unitCost, Money.of(1200, Currency.cdf));

      expect(draft.items[1].label, 'Perles');
      expect(draft.items[1].quantity, 10);
      expect(draft.items[1].unitCost, Money.of(500, Currency.cdf));

      // Tout coût présent ⇒ brouillon prêt pour la validation (R11.4).
      expect(draft.isReadyForValidation, isTrue);
    });

    test('la devise de ligne prime sur la devise globale', () {
      final draft = mapper.toDraft(
        {
          'currency': 'USD',
          'lines': [
            {'label': 'Sac', 'quantity': 1, 'unitPriceMinor': 999, 'currency': 'XOF'},
          ],
        },
        storeId: 's',
      );
      expect(draft.items.single.unitCost, Money.of(999, Currency.xof));
    });

    test('clés alternatives (items/articles) et unitCostMinor', () {
      final draft = mapper.toDraft(
        {
          'items': [
            {'label': 'X', 'quantity': 2, 'unitCostMinor': 250},
          ],
        },
        storeId: 's',
      );
      expect(draft.items.single.unitCost, Money.of(250, Currency.usd));
    });
  });

  group('Validation Money — coûts invalides normalisés à null (R11.4, R18.3)', () {
    test('coût absent ⇒ unitCost null et validation bloquée', () {
      final draft = mapper.toDraft(
        {
          'lines': [
            {'label': 'A', 'quantity': 1},
          ],
        },
        storeId: 's',
      );
      expect(draft.items.single.unitCost, isNull);
      expect(draft.items.single.hasUnitCost, isFalse);
      expect(draft.isReadyForValidation, isFalse);
    });

    test('coût négatif ⇒ rejeté (null), jamais stocké négatif', () {
      final draft = mapper.toDraft(
        {
          'lines': [
            {'label': 'A', 'quantity': 1, 'unitPriceMinor': -100},
          ],
        },
        storeId: 's',
      );
      expect(draft.items.single.unitCost, isNull);
    });

    test('coût flottant ⇒ rejeté (null), jamais tronqué', () {
      final draft = mapper.toDraft(
        {
          'lines': [
            {'label': 'A', 'quantity': 1, 'unitPriceMinor': 12.5},
          ],
        },
        storeId: 's',
      );
      expect(draft.items.single.unitCost, isNull);
    });

    test('chaîne non entière ("12.5") ⇒ rejetée (null)', () {
      final draft = mapper.toDraft(
        {
          'lines': [
            {'label': 'A', 'quantity': 1, 'unitPriceMinor': '12.5'},
          ],
        },
        storeId: 's',
      );
      expect(draft.items.single.unitCost, isNull);
    });

    test('flottant entier (1200.0) ⇒ accepté comme 1200', () {
      final draft = mapper.toDraft(
        {
          'currency': 'USD',
          'lines': [
            {'label': 'A', 'quantity': 1, 'unitPriceMinor': 1200.0},
          ],
        },
        storeId: 's',
      );
      expect(draft.items.single.unitCost, Money.of(1200, Currency.usd));
    });
  });

  group('Désérialisation robuste — payload absent/mal typé sans crash', () {
    test('réponse vide ⇒ brouillon sans article', () {
      final draft = mapper.toDraft(const {}, storeId: 's');
      expect(draft.items, isEmpty);
    });

    test('lines mal typé (String) ⇒ aucune ligne, pas de crash', () {
      final draft = mapper.toDraft(
        {'lines': 'pas une liste'},
        storeId: 's',
      );
      expect(draft.items, isEmpty);
    });

    test('éléments de lines non-objets ⇒ ignorés silencieusement', () {
      final draft = mapper.toDraft(
        {
          'lines': [
            'texte',
            42,
            null,
            {'label': 'OK', 'quantity': 1, 'unitPriceMinor': 100},
          ],
        },
        storeId: 's',
      );
      expect(draft.items.length, 1);
      expect(draft.items.single.label, 'OK');
    });

    test('champs mal typés ⇒ valeurs sûres (label vide, quantité 0)', () {
      final draft = mapper.toDraft(
        {
          'lines': [
            {'label': 123, 'quantity': 'abc', 'unitPriceMinor': <String, dynamic>{}},
          ],
        },
        storeId: 's',
      );
      final item = draft.items.single;
      expect(item.label, '');
      expect(item.quantity, 0);
      expect(item.unitCost, isNull);
    });

    test('quantité négative ⇒ bornée à 0', () {
      final draft = mapper.toDraft(
        {
          'lines': [
            {'label': 'A', 'quantity': -5, 'unitPriceMinor': 100},
          ],
        },
        storeId: 's',
      );
      expect(draft.items.single.quantity, 0);
    });

    test('devise inconnue ⇒ USD par défaut', () {
      final draft = mapper.toDraft(
        {
          'currency': 'ZZZ',
          'lines': [
            {'label': 'A', 'quantity': 1, 'unitPriceMinor': 100},
          ],
        },
        storeId: 's',
      );
      expect(draft.items.single.unitCost!.currency, Currency.usd);
    });
  });
}
