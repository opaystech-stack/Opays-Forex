import 'package:glados/glados.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/features/intelligence/domain/extracted_item.dart';
import 'package:opaysbiz/features/intelligence/domain/fuzzy_matcher.dart';

/// Feature: intelligent-stock-rag-ocr, Property 13
///
/// **Property 13: Fuzzy match restreint au catalogue de la Boutique_Active.**
/// Pour tout Article_Extrait ([ExtractedItem]) et tout Catalogue
/// (`List<Product>`), les candidats proposés par le [FuzzyMatcher] :
///
/// * appartiennent **tous** au Catalogue de la Boutique_Active — chaque
///   `productId` retourné est l'`id` d'un produit du catalogue fourni ;
/// * sont **ordonnés par score de similarité décroissant**.
///
/// Cible sous test : l'implémentation pure [TokenSimilarityFuzzyMatcher]. Aucun
/// réseau, aucune base de données, aucun rendu : la propriété est vérifiée sur
/// des données pures et déterministes.
///
/// Bibliothèque PBT : `glados` (≥ 100 itérations via `ExploreConfig`). Les
/// générateurs produisent des Article_Extrait et des Catalogues aléatoires
/// (libellés issus d'un vocabulaire produit + bruit, tailles de catalogue
/// variables, y compris vide).
///
/// Validates: Requirements 11.2

/// Vocabulaire de mots-produits réalistes pour générer libellés et noms.
const List<String> _vocabulary = <String>[
  'pagne',
  'wax',
  'perle',
  'collier',
  'bracelet',
  'tissu',
  'savon',
  'huile',
  'riz',
  'farine',
  'sucre',
  'café',
  'thé',
  'boîte',
  'sac',
  'rouge',
  'bleu',
  'doré',
];

/// Cas de test : un libellé d'Article_Extrait et un Catalogue de produits.
class _FuzzyCase {
  const _FuzzyCase(this.label, this.catalogue);

  final String label;
  final List<Product> catalogue;

  @override
  String toString() =>
      'label="$label", catalogue=${catalogue.map((p) => '${p.id}:${p.name}').toList()}';
}

/// Construit un [Product] minimal (seuls `id` et `name` importent au matcher).
Product _product(String id, String name) => Product(
      id: id,
      sku: 'sku-$id',
      name: name,
      sellingPriceMinor: 0,
      currency: 'USD',
      lowStockThreshold: 0,
      storeId: 'store-1',
      updatedAt: DateTime.fromMillisecondsSinceEpoch(0),
    );

extension _FuzzyAny on Any {
  /// Un mot du vocabulaire produit.
  Generator<String> get productWord => choose(_vocabulary);

  /// Une phrase de 1 à 3 mots du vocabulaire (nom de produit plausible).
  Generator<String> get productPhrase =>
      listWithLengthInRange(1, 4, productWord).map((w) => w.join(' '));

  /// Un texte de produit : phrase de vocabulaire, ou bruit de lettres (variantes
  /// / fautes), ou chaîne vide (cas dégénéré).
  Generator<String> get productText => oneOf<String>(<Generator<String>>[
        productPhrase,
        lowercaseLetters,
      ]);

  /// Un produit de catalogue avec un identifiant non vide et un nom.
  Generator<Product> get product => combine2(
        nonEmptyLowercaseLetters,
        productText,
        _product,
      );

  /// Un catalogue de taille variable (y compris vide).
  Generator<List<Product>> get catalogue => list(product);

  /// Un cas de fuzzy match : libellé d'article + catalogue.
  Generator<_FuzzyCase> get fuzzyCase => combine2(
        productText,
        catalogue,
        _FuzzyCase.new,
      );
}

void main() {
  // Feature: intelligent-stock-rag-ocr, Property 13
  //
  // Property 13 — Fuzzy match restreint au catalogue de la Boutique_Active.
  // Pour tout Article_Extrait et tout Catalogue, les candidats du FuzzyMatcher
  // appartiennent tous au Catalogue fourni et sont triés par score décroissant.
  //
  // Validates: Requirements 11.2
  const FuzzyMatcher matcher = TokenSimilarityFuzzyMatcher();

  Glados<_FuzzyCase>(
    any.fuzzyCase,
    // ignore: avoid_redundant_argument_values
    ExploreConfig(numRuns: 100),
  ).test('Feature: intelligent-stock-rag-ocr, Property 13', (testCase) {
    final item = ExtractedItem(label: testCase.label, quantity: 1);
    final candidates = matcher.match(item, testCase.catalogue);

    final catalogueIds = testCase.catalogue.map((p) => p.id).toSet();

    // 1) Tout candidat appartient au Catalogue de la Boutique_Active (R11.2).
    for (final candidate in candidates) {
      expect(
        catalogueIds.contains(candidate.productId),
        isTrue,
        reason: 'Le candidat "${candidate.productId}" n\'appartient pas au '
            'catalogue $catalogueIds',
      );
    }

    // 2) La liste est triée par score de similarité décroissant (R11.2).
    for (var i = 0; i + 1 < candidates.length; i++) {
      expect(
        candidates[i].score,
        greaterThanOrEqualTo(candidates[i + 1].score),
        reason: 'Candidats non triés : position $i '
            '(${candidates[i].score}) < position ${i + 1} '
            '(${candidates[i + 1].score})',
      );
    }

    // Invariants de soutien : scores bornés à [0, 1] et au plus un candidat par
    // produit du catalogue.
    for (final candidate in candidates) {
      expect(candidate.score, greaterThanOrEqualTo(0.0));
      expect(candidate.score, lessThanOrEqualTo(1.0));
    }
    expect(candidates.length, lessThanOrEqualTo(testCase.catalogue.length));
  });
}
