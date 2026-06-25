import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/intelligence/domain/intelligence_domain.dart';

/// Tests d'exemple des modèles immuables de la couche `intelligence` (task 4.1).
///
/// Cible la **robustesse de la désérialisation** (exigence transversale : un
/// `fromJson` ne doit jamais lever sur des champs absents ou mal typés issus du
/// Backend/OCR, considérés comme données non fiables) et les invariants des
/// value objects (`Money` réutilisé, score borné à `[0, 1]`, quota `null` =
/// illimité).
void main() {
  group('ExtractedItem.fromJson', () {
    test('mappe un JSON complet vers Money (unités mineures + devise)', () {
      final item = ExtractedItem.fromJson({
        'label': '  Savon  ',
        'quantity': 12,
        'unitCostMinor': 1500,
        'currency': 'CDF',
        'productId': 'prod-1',
      });

      expect(item.label, 'Savon'); // trim appliqué
      expect(item.quantity, 12);
      expect(item.unitCost, Money.of(1500, Currency.cdf));
      expect(item.matchedProductId, 'prod-1');
      expect(item.hasUnitCost, isTrue);
    });

    test('ne lève pas sur un JSON vide et retombe sur des valeurs sûres', () {
      final item = ExtractedItem.fromJson(const {});

      expect(item.label, '');
      expect(item.quantity, 0);
      expect(item.unitCost, isNull); // coût absent => nullable (R11.4)
      expect(item.matchedProductId, isNull);
      expect(item.hasUnitCost, isFalse);
    });

    test('tolère des champs mal typés (chaînes numériques, types inattendus)', () {
      final item = ExtractedItem.fromJson({
        'label': 42, // mauvais type => ''
        'quantity': '7', // chaîne numérique => 7
        'unitCostMinor': '250', // chaîne numérique => Money
        'currency': 'XOF',
        'productId': 99, // mauvais type => null
      });

      expect(item.label, '');
      expect(item.quantity, 7);
      expect(item.unitCost, Money.of(250, Currency.xof));
      expect(item.matchedProductId, isNull);
    });

    test('quantité négative ramenée à 0 ; devise inconnue => USD', () {
      final item = ExtractedItem.fromJson({
        'label': 'X',
        'quantity': -5,
        'unitCostMinor': 100,
        'currency': 'ZZZ',
      });

      expect(item.quantity, 0);
      expect(item.unitCost, Money.of(100, Currency.usd));
    });

    test('round-trip toJson/fromJson préserve la valeur (coût présent)', () {
      final original = ExtractedItem(
        label: 'Riz',
        quantity: 3,
        unitCost: Money.of(2000, Currency.usd),
        matchedProductId: 'prod-9',
      );
      final restored = ExtractedItem.fromJson(original.toJson());
      expect(restored, original);
    });

    test('round-trip toJson/fromJson préserve un coût absent (nullable)', () {
      const original = ExtractedItem(label: 'Sel', quantity: 1);
      final restored = ExtractedItem.fromJson(original.toJson());
      expect(restored, original);
      expect(restored.unitCost, isNull);
    });
  });

  group('BrouillonAlimentation.fromJson', () {
    test('construit les items et ignore les lignes non-objets', () {
      final draft = BrouillonAlimentation.fromJson({
        'id': 'd1',
        'storeId': 's1',
        'source': 'whatsapp',
        'items': [
          {'label': 'A', 'quantity': 2, 'unitCostMinor': 100, 'currency': 'USD'},
          'ligne-invalide', // ignorée
          {'label': 'B', 'quantity': 1},
        ],
      });

      expect(draft.id, 'd1');
      expect(draft.storeId, 's1');
      expect(draft.source, StockFeedSource.whatsapp);
      expect(draft.items, hasLength(2));
      expect(draft.isReadyForValidation, isFalse); // B sans coût
      expect(draft.itemsMissingCost, hasLength(1));
    });

    test('JSON vide => brouillon vide, source par défaut mobile', () {
      final draft = BrouillonAlimentation.fromJson(const {});

      expect(draft.id, '');
      expect(draft.storeId, '');
      expect(draft.source, StockFeedSource.mobile);
      expect(draft.items, isEmpty);
      expect(draft.isReadyForValidation, isFalse);
    });

    test('isReadyForValidation vrai quand tous les items ont un coût', () {
      final draft = BrouillonAlimentation.fromJson({
        'id': 'd2',
        'storeId': 's2',
        'items': [
          {'label': 'A', 'quantity': 2, 'unitCostMinor': 100, 'currency': 'USD'},
          {'label': 'B', 'quantity': 1, 'unitCostMinor': 50, 'currency': 'USD'},
        ],
      });

      expect(draft.isReadyForValidation, isTrue);
      expect(draft.itemsMissingCost, isEmpty);
    });
  });

  group('MatchCandidate', () {
    test('fromJson borne le score hors plage dans [0, 1]', () {
      expect(MatchCandidate.fromJson({'score': 5.0}).score, 1.0);
      expect(MatchCandidate.fromJson({'score': -2.0}).score, 0.0);
      expect(MatchCandidate.fromJson({'score': 0.42}).score, 0.42);
    });

    test('fromJson tolère un JSON vide / mal typé', () {
      final c = MatchCandidate.fromJson(const {});
      expect(c.productId, '');
      expect(c.name, '');
      expect(c.score, 0.0);
    });

    test('of() borne le score (clamp) sans lever', () {
      expect(MatchCandidate.of(productId: 'p', name: 'n', score: 2).score, 1.0);
      expect(MatchCandidate.of(productId: 'p', name: 'n', score: -1).score, 0.0);
    });
  });

  group('RagUsage', () {
    test('quotaBytes null => illimité (jamais épuisé)', () {
      final usage = RagUsage.fromJson({'usedBytes': 1000});
      expect(usage.isUnlimited, isTrue);
      expect(usage.quotaBytes, isNull);
      expect(usage.remainingBytes, isNull);
      expect(usage.isExhausted, isFalse);
      expect(usage.ratio, 0.0);
    });

    test('sentinelle négative interprétée comme illimitée', () {
      final usage = RagUsage.fromJson({'usedBytes': 10, 'quotaBytes': -1});
      expect(usage.isUnlimited, isTrue);
    });

    test('quota fini calcule restant, épuisement et ratio borné', () {
      final usage = RagUsage.fromJson({
        'usedBytes': 30,
        'quotaBytes': 100,
      });
      expect(usage.remainingBytes, 70);
      expect(usage.isExhausted, isFalse);
      expect(usage.ratio, 0.3);

      final full = RagUsage.fromJson({'usedBytes': 150, 'quotaBytes': 100});
      expect(full.remainingBytes, 0);
      expect(full.isExhausted, isTrue);
      expect(full.ratio, 1.0);
    });

    test('JSON vide / usedBytes négatif => 0', () {
      expect(RagUsage.fromJson(const {}).usedBytes, 0);
      expect(RagUsage.fromJson({'usedBytes': -5}).usedBytes, 0);
    });
  });

  group('SubscriptionView', () {
    test('lockedFeatures explicites parsées et requêtables', () {
      final view = SubscriptionView.fromJson({
        'plan': 'PRO',
        'lockedFeatures': ['rag_vectoriel', 'ai_agents'],
      });
      expect(view.plan, 'PRO');
      expect(view.isLocked('rag_vectoriel'), isTrue);
      expect(view.isUnlocked('ai_assistant'), isTrue);
    });

    test('dérive lockedFeatures = allFeatures - features si non explicites', () {
      final view = SubscriptionView.fromJson({
        'planCode': 'GRATUIT',
        'allFeatures': ['a', 'b', 'c'],
        'features': ['a'],
      });
      expect(view.plan, 'GRATUIT');
      expect(view.lockedFeatures, {'b', 'c'});
    });

    test('JSON vide => plan vide, aucune fonctionnalité verrouillée', () {
      final view = SubscriptionView.fromJson(const {});
      expect(view.plan, '');
      expect(view.lockedFeatures, isEmpty);
      expect(view.isLocked('rag_vectoriel'), isFalse);
    });

    test('ignore les éléments mal typés/vides dans les listes', () {
      final view = SubscriptionView.fromJson({
        'plan': 'PRO',
        'lockedFeatures': ['rag_vectoriel', 1, '', '  '],
      });
      expect(view.lockedFeatures, {'rag_vectoriel'});
    });
  });
}
