import 'package:glados/glados.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/intelligence/data/ocr_draft_mapper.dart';

/// Test de propriété (PBT) — Feature: intelligent-stock-rag-ocr, Property 12.
///
/// **Property 12 : Construction fidèle du Brouillon_Alimentation depuis l'OCR.**
/// Pour TOUTE sortie du Service_OCR (liste d'Article_Extrait), le
/// `BrouillonAlimentation` construit contient **un `ExtractedItem` par
/// Article_Extrait** reflétant son nom, sa quantité et son prix d'achat unitaire
/// `unitCostMinor`.
///
/// **Validates: Requirements 10.3**
///
/// Cible sous test : [OcrDraftMapper.toDraft] (couche `data`, logique pure :
/// aucun effet de bord, aucun réseau) —
/// `lib/features/intelligence/data/ocr_draft_mapper.dart`.
///
/// Bibliothèque PBT : `glados` (≥ 100 itérations via `ExploreConfig`).
///
/// ## Stratégie de génération (générateur intelligent)
/// Le générateur produit des sorties OCR variées : un nombre arbitraire
/// d'articles, chacun avec un libellé non vide, une quantité (fournie comme
/// entier OU comme chaîne numérique) et un coût unitaire couvrant **tous** les
/// cas de la validation `Money` (R11.4, R18.3) :
///   0. entier d'unités mineures valide  → coût retenu ;
///   1. chaîne numérique entière valide   → coût retenu ;
///   2. valeur `null` explicite           → coût absent ;
///   3. clé absente                       → coût absent ;
///   4. entier négatif                    → coût rejeté (absent) ;
///   5. flottant (partie fractionnaire)   → coût rejeté (absent).
/// L'oracle (libellé/quantité/coût attendus) est calculé **indépendamment** de
/// l'implémentation, à partir de la décision de génération — ce n'est donc pas
/// une tautologie.

/// Codes de devise valides (sous-ensemble de [Currency]).
const List<String> _currencyCodes = ['USD', 'CDF', 'XOF', 'XAF', 'NGN', 'GHS'];

/// Cas d'un article généré : la ligne JSON injectée + l'oracle attendu.
class _ArticleCase {
  const _ArticleCase({
    required this.json,
    required this.expectedLabel,
    required this.expectedQuantity,
    required this.expectedMinor,
  });

  /// Ligne telle qu'envoyée dans la réponse OCR (`lines[i]`).
  final Map<String, dynamic> json;

  /// Libellé attendu de l'`ExtractedItem` résultant.
  final String expectedLabel;

  /// Quantité attendue.
  final int expectedQuantity;

  /// Coût unitaire (unités mineures) attendu, ou `null` si le coût doit être
  /// considéré comme absent/invalide (bloquant pour la validation, R11.4).
  final int? expectedMinor;
}

/// Cas OCR complet : la réponse brute + la devise attendue + les articles.
class _OcrCase {
  const _OcrCase(this.response, this.currency, this.articles);

  final Map<String, dynamic> response;
  final Currency currency;
  final List<_ArticleCase> articles;
}

/// Construit un [_ArticleCase] à partir des décisions de génération.
_ArticleCase _buildArticle(
  String label,
  int qtyVariant,
  int qtyValue,
  int costVariant,
  int costValue,
) {
  final qtyJson = qtyVariant == 0 ? qtyValue : '$qtyValue' as Object;

  Object? costJson;
  var includeCost = true;
  int? expectedMinor;
  switch (costVariant) {
    case 0: // entier valide
      costJson = costValue;
      expectedMinor = costValue;
    case 1: // chaîne numérique entière
      costJson = '$costValue';
      expectedMinor = costValue;
    case 2: // null explicite
      costJson = null;
      expectedMinor = null;
    case 3: // clé absente
      includeCost = false;
      expectedMinor = null;
    case 4: // entier négatif ⇒ rejeté
      costJson = -(costValue + 1);
      expectedMinor = null;
    default: // flottant ⇒ rejeté
      costJson = costValue + 0.5;
      expectedMinor = null;
  }

  final line = <String, dynamic>{
    'label': label,
    'quantity': qtyJson,
  };
  if (includeCost) {
    line['unitPriceMinor'] = costJson;
  }

  return _ArticleCase(
    json: line,
    expectedLabel: label,
    expectedQuantity: qtyValue,
    expectedMinor: expectedMinor,
  );
}

/// Générateur d'un article (libellé, quantité, coût) couvrant tous les cas.
Generator<_ArticleCase> _articleCaseGen() => any.combine2(
      any.nonEmptyLetterOrDigits,
      any.combine2(
        any.combine2(
          any.intInRange(0, 2),
          any.intInRange(0, 100000),
          (int variant, int value) => (variant, value),
        ),
        any.combine2(
          any.intInRange(0, 6),
          any.intInRange(0, 1000000),
          (int variant, int value) => (variant, value),
        ),
        ((int, int) qty, (int, int) cost) => (qty, cost),
      ),
      (String label, ((int, int), (int, int)) rest) {
        final (qty, cost) = rest;
        return _buildArticle(label, qty.$1, qty.$2, cost.$1, cost.$2);
      },
    );

/// Générateur d'une sortie OCR complète (devise + liste d'articles).
Generator<_OcrCase> _ocrCaseGen() => any.combine2(
      any.choose(_currencyCodes),
      any.list(_articleCaseGen()),
      (String code, List<_ArticleCase> articles) {
        final response = <String, dynamic>{
          'currency': code,
          'lines': articles.map((a) => a.json).toList(growable: false),
        };
        return _OcrCase(response, currencyFromCode(code), articles);
      },
    );

void main() {
  const mapper = OcrDraftMapper();

  Glados<_OcrCase>(
    _ocrCaseGen(),
    ExploreConfig(numRuns: 200),
  ).test(
    'Feature: intelligent-stock-rag-ocr, Property 12 — un ExtractedItem par '
    'Article_Extrait reflétant nom, quantité et unitCostMinor '
    '(Validates: Requirements 10.3)',
    (_OcrCase c) {
      final draft = mapper.toDraft(c.response, storeId: 'store-1');

      // Un élément par Article_Extrait : cardinalité et ordre préservés.
      expect(draft.items.length, c.articles.length);

      for (var i = 0; i < c.articles.length; i++) {
        final item = draft.items[i];
        final expected = c.articles[i];

        // Le nom est reflété fidèlement.
        expect(item.label, expected.expectedLabel);

        // La quantité est reflétée fidèlement.
        expect(item.quantity, expected.expectedQuantity);

        if (expected.expectedMinor == null) {
          // Coût absent/invalide ⇒ null (bloque la validation, R11.4).
          expect(item.unitCost, isNull);
        } else {
          // Coût valide ⇒ Money(entier d'unités mineures, devise de la facture).
          expect(item.unitCost, isNotNull);
          expect(item.unitCost!.amountMinor, expected.expectedMinor);
          expect(item.unitCost!.currency, c.currency);
        }
      }
    },
  );
}
