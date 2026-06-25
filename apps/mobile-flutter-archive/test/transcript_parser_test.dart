import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/pos/domain/pos_models.dart';
import 'package:opaysbiz/features/voice_sale/domain/transcript_parser.dart';

/// Tests unitaires du `TranscriptParser` (vente vocale → lignes de panier).
///
/// La logique est pure (aucune base, aucun réseau) : on vérifie le rapprochement
/// des produits du Catalogue et la déduction de la quantité (chiffres et nombres
/// en lettres français), conformément au flux Gatekeeper où le transcript ne
/// produit que des `CartLine` en mémoire.
void main() {
  const parser = TranscriptParser();

  const catalog = [
    PosProduct(
      id: 'p-wax',
      name: 'Tissu wax',
      unitPriceMinor: 2500,
      currency: Currency.usd,
    ),
    PosProduct(
      id: 'p-collier-perles',
      name: 'Collier en perles',
      unitPriceMinor: 4500,
      currency: Currency.usd,
    ),
    PosProduct(
      id: 'p-collier',
      name: 'Collier',
      unitPriceMinor: 1500,
      currency: Currency.usd,
    ),
  ];

  test('quantité en chiffres précédant le produit', () {
    final lines = parser.parse('3 tissu wax', catalog);
    expect(lines, hasLength(1));
    expect(lines.single.productId, 'p-wax');
    expect(lines.single.quantity, 3);
  });

  test('quantité en toutes lettres (français)', () {
    final lines = parser.parse('deux tissu wax', catalog);
    expect(lines.single.quantity, 2);
  });

  test('quantité par défaut = 1 quand non précisée', () {
    final lines = parser.parse('tissu wax', catalog);
    expect(lines.single.quantity, 1);
  });

  test('insensible aux accents, à la casse et à la ponctuation', () {
    final lines = parser.parse('TROIS Tîssu Wax,', catalog);
    expect(lines.single.quantity, 3);
    expect(lines.single.productId, 'p-wax');
  });

  test('plusieurs produits dans un même énoncé', () {
    final lines = parser.parse('deux tissu wax et trois collier', catalog);
    final byId = {for (final l in lines) l.productId: l.quantity};
    expect(byId['p-wax'], 2);
    expect(byId['p-collier'], 3);
  });

  test('priorité au nom le plus long sans double comptage (overlap)', () {
    // « collier en perles » ne doit pas aussi créer une ligne « collier ».
    final lines = parser.parse('deux collier en perles', catalog);
    expect(lines, hasLength(1));
    expect(lines.single.productId, 'p-collier-perles');
    expect(lines.single.quantity, 2);
  });

  test('produit inconnu → aucune ligne', () {
    final lines = parser.parse('bonjour je voudrais une chemise', catalog);
    expect(lines, isEmpty);
  });

  test('transcript vide → aucune ligne', () {
    expect(parser.parse('', catalog), isEmpty);
    expect(parser.parse('   ', catalog), isEmpty);
  });

  test('occurrences multiples du même produit → quantités cumulées', () {
    final lines = parser.parse('deux tissu wax puis trois tissu wax', catalog);
    expect(lines, hasLength(1));
    expect(lines.single.productId, 'p-wax');
    expect(lines.single.quantity, 5);
  });
}
