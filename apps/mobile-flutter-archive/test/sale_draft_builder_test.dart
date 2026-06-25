import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/voice_sale/data/product_resolver.dart';
import 'package:opaysbiz/features/voice_sale/domain/sale_draft.dart';
import 'package:opaysbiz/features/voice_sale/domain/sale_draft_builder.dart';

/// Résolveur de test qui apparie un nom prononcé à un produit canonique.
class _StubResolver implements ProductResolver {
  const _StubResolver(this.spoken, this.id, this.canonical);

  final String spoken;
  final String id;
  final String canonical;

  @override
  ProductResolution resolve(String spokenName) {
    if (spokenName.toLowerCase().contains(spoken)) {
      return ProductResolution.resolved(id, canonical);
    }
    return ProductResolution.unresolved(spokenName);
  }
}

void main() {
  const builder = SaleDraftBuilder();

  group('SaleDraftBuilder — transcription vide (R3.6)', () {
    test('chaîne vide => aucun brouillon', () {
      expect(builder.build(''), isNull);
    });

    test('chaîne blanche => aucun brouillon', () {
      expect(builder.build('   \t  '), isNull);
    });
  });

  group('SaleDraftBuilder — phrase bien formée (R3.3)', () {
    test('« 3 robes à 5000 francs » => qty/produit/prix + total', () {
      final draft = builder.build('3 robes à 5000 francs')!;

      expect(draft.quantity.valueOrNull, 3);
      expect(draft.productName.valueOrNull, 'robes');
      expect(draft.currency, Currency.cdf);
      // 5000 unités majeures CDF (2 décimales) => 500000 unités mineures.
      expect(draft.unitPriceMinor.valueOrNull, 500000);
      expect(draft.totalMinor.valueOrNull, 1500000); // 3 × 500000
      expect(draft.isComplete, isTrue);
      expect(draft.missingFields, isEmpty);
      expect(draft.productResolved, isFalse);
      expect(draft.rawTranscript, '3 robes à 5000 francs');
    });

    test('nombres en toutes lettres « cinq sacs à deux mille francs »', () {
      final draft = builder.build('cinq sacs à deux mille francs')!;

      expect(draft.quantity.valueOrNull, 5);
      expect(draft.productName.valueOrNull, 'sacs');
      expect(draft.unitPriceMinor.valueOrNull, 200000); // 2000 × 100
      expect(draft.totalMinor.valueOrNull, 1000000);
    });

    test('groupes de milliers « 1 robe à 5 000 francs »', () {
      final draft = builder.build('1 robe à 5 000 francs')!;

      expect(draft.quantity.valueOrNull, 1);
      expect(draft.unitPriceMinor.valueOrNull, 500000);
    });

    test('insensible casse/ponctuation/accents', () {
      final draft = builder.build('Vends 2 COLLIERS, à 1500 FC !')!;

      expect(draft.quantity.valueOrNull, 2);
      expect(draft.productName.valueOrNull, 'COLLIERS');
      expect(draft.unitPriceMinor.valueOrNull, 150000);
    });
  });

  group("SaleDraftBuilder — devises (décimales d'affichage)", () {
    test('dollars => USD, 2 décimales', () {
      final draft = builder.build('2 robes à 10 dollars')!;
      expect(draft.currency, Currency.usd);
      expect(draft.unitPriceMinor.valueOrNull, 1000); // 10 × 100
    });

    test('fcfa => XOF, 0 décimale (pas de centime)', () {
      final draft = builder.build('3 pagnes à 5000 fcfa')!;
      expect(draft.currency, Currency.xof);
      expect(draft.unitPriceMinor.valueOrNull, 5000); // pas de mise à l'échelle
      expect(draft.totalMinor.valueOrNull, 15000);
    });
  });

  group('SaleDraftBuilder — champs partiels (R4.7)', () {
    test('quantité seule « trois robes » => prix manquant', () {
      final draft = builder.build('trois robes')!;

      expect(draft.quantity.valueOrNull, 3);
      expect(draft.productName.valueOrNull, 'robes');
      expect(draft.unitPriceMinor.isMissing, isTrue);
      expect(draft.isComplete, isFalse);
      expect(draft.missingFields, ['unitPriceMinor']);
    });

    test('texte sans nombre ni produit reconnaissable => brouillon partiel, pas null', () {
      final draft = builder.build('euh bonjour')!;
      expect(draft, isNotNull);
      expect(draft.quantity.isMissing, isTrue);
      expect(draft.unitPriceMinor.isMissing, isTrue);
    });
  });

  group('SaleDraftBuilder — résolution produit (R10)', () {
    test('résolveur appariant => nom canonique + productResolved=true', () {
      const resolved = SaleDraftBuilder(
        productResolver: _StubResolver('robe', 'p-1', 'Robe wax'),
      );
      final draft = resolved.build('2 robes à 3000 francs')!;

      expect(draft.productResolved, isTrue);
      expect(draft.productName.valueOrNull, 'Robe wax');
    });
  });
}
