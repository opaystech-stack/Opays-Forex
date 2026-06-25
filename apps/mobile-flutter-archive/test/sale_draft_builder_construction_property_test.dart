import 'package:glados/glados.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/voice_sale/domain/sale_draft_builder.dart';

/// Test de propriété — Feature: mobile-voice-first-ui, Property 6.
///
/// **Property 6 : Construction du Brouillon_Vente depuis la dictée.**
/// Pour toute phrase de vente bien formée (quantité, nom de produit, prix
/// unitaire), [SaleDraftBuilder] produit un Brouillon_Vente dont les champs
/// renseignés reflètent les valeurs dictées, et dont le total calculé est égal
/// à quantité × prix unitaire (en unités mineures).
///
/// **Validates: Requirements 3.3**
///
/// Cible sous test : [SaleDraftBuilder.build] (couche `domain`, logique pure :
/// aucun effet de bord, aucune persistance, aucun réseau). Bibliothèque PBT :
/// `glados` (≥ 100 itérations via `ExploreConfig`).
///
/// Générateur intelligent : on rend une phrase française **bien formée** que le
/// constructeur accepte, cohérente avec ses règles d'analyse —
/// « {quantité} {produit} à {prix} {devise} ». Le marqueur de prix « à »
/// rattache le second nombre au prix unitaire (le premier nombre devient la
/// quantité), et le mot de devise porte le nombre de décimales attendu. Le nom
/// de produit est tiré d'un vocabulaire de mots simples qui survivent à
/// l'analyse (ni nombre, ni mot-outil, ni mot-devise).

/// Mot de devise dicté + devise attendue correspondante.
class _CurrencyWord {
  const _CurrencyWord(this.word, this.currency);
  final String word;
  final Currency currency;
}

/// Vocabulaire de noms de produits sûrs : mots simples en minuscules,
/// non reconnus comme nombres, mots-outils ou devises par le constructeur.
const List<String> _productVocabulary = [
  'robes',
  'perles',
  'colliers',
  'bracelets',
  'pagnes',
  'chemises',
  'sacs',
  'foulards',
  'boubous',
  'ceintures',
  'montres',
  'lampes',
];

/// Devises dictées couvrant les deux échelles (0 et 2 décimales).
const List<_CurrencyWord> _currencyWords = [
  _CurrencyWord('francs', Currency.cdf), // 2 décimales
  _CurrencyWord('fc', Currency.cdf), // 2 décimales
  _CurrencyWord('dollars', Currency.usd), // 2 décimales
  _CurrencyWord('nairas', Currency.ngn), // 2 décimales
  _CurrencyWord('cedis', Currency.ghs), // 2 décimales
  _CurrencyWord('fcfa', Currency.xof), // 0 décimale
  _CurrencyWord('cfa', Currency.xof), // 0 décimale
  _CurrencyWord('xaf', Currency.xaf), // 0 décimale
];

/// Cas de vente bien formé généré.
class _SaleCase {
  const _SaleCase({
    required this.quantity,
    required this.productName,
    required this.unitPriceMajor,
    required this.currencyWord,
  });

  final int quantity;
  final String productName;
  final int unitPriceMajor;
  final _CurrencyWord currencyWord;

  Currency get currency => currencyWord.currency;

  /// Phrase française bien formée acceptée par le constructeur.
  String get phrase =>
      '$quantity $productName à $unitPriceMajor ${currencyWord.word}';

  @override
  String toString() => '"$phrase"';
}

extension _SaleCaseAny on Any {
  /// Quantité dictée strictement positive (1..999).
  Generator<int> get quantity => any.int.map((s) => 1 + (s.abs() % 999));

  /// Prix unitaire dicté en unités majeures, positif (1..1 000 000).
  Generator<int> get unitPriceMajor =>
      any.int.map((s) => 1 + (s.abs() % 1000000));

  Generator<String> get productName => choose(_productVocabulary);

  Generator<_CurrencyWord> get currencyWord => choose(_currencyWords);

  Generator<_SaleCase> get saleCase => quantity.bind(
        (q) => productName.bind(
          (name) => unitPriceMajor.bind(
            (price) => currencyWord.map(
              (cur) => _SaleCase(
                quantity: q,
                productName: name,
                unitPriceMajor: price,
                currencyWord: cur,
              ),
            ),
          ),
        ),
      );
}

void main() {
  const builder = SaleDraftBuilder();

  Glados<_SaleCase>(
    any.saleCase,
    ExploreConfig(numRuns: 200),
  ).test(
    'Feature: mobile-voice-first-ui, Property 6 — '
    'le Brouillon_Vente reflète les valeurs dictées et '
    'total == quantité × prix unitaire (Validates: Requirements 3.3)',
    (saleCase) {
      final draft = builder.build(saleCase.phrase);

      // Une phrase non vide produit toujours un brouillon (R3.3 / R3.6).
      expect(draft, isNotNull, reason: 'phrase non vide ⇒ brouillon non nul');
      final built = draft!;

      // Échelle des unités mineures selon la devise dictée.
      final scale = _pow10(minorUnitDigits(saleCase.currency));
      final expectedUnitPriceMinor = saleCase.unitPriceMajor * scale;

      // La devise reconnue correspond à celle dictée.
      expect(built.currency, saleCase.currency);

      // Champ produit renseigné = nom dicté (résolveur par défaut « non résolu »
      // ⇒ on conserve le nom prononcé).
      expect(built.productName.isPresent, isTrue);
      expect(built.productName.valueOrNull, saleCase.productName);

      // Champ quantité renseigné = quantité dictée.
      expect(built.quantity.isPresent, isTrue);
      expect(built.quantity.valueOrNull, saleCase.quantity);

      // Champ prix unitaire renseigné = prix dicté converti en unités mineures.
      expect(built.unitPriceMinor.isPresent, isTrue);
      expect(built.unitPriceMinor.valueOrNull, expectedUnitPriceMinor);

      // Total calculé = quantité × prix unitaire (unités mineures).
      expect(built.totalMinor.isPresent, isTrue);
      expect(
        built.totalMinor.valueOrNull,
        saleCase.quantity * expectedUnitPriceMinor,
        reason: 'total doit valoir quantité × prix unitaire (mineures)',
      );
    },
  );
}

/// 10 puissance [digits] (échelle des unités mineures).
int _pow10(int digits) {
  var result = 1;
  for (var i = 0; i < digits; i++) {
    result *= 10;
  }
  return result;
}
