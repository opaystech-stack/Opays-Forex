import 'package:glados/glados.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/voice_sale/domain/sale_draft.dart';
import 'package:opaysbiz/features/voice_sale/presentation/confirmation_sheet.dart';

/// Test de propriété — Feature: mobile-voice-first-ui, Property 8.
///
/// **Property 8 : Rendu complet du récapitulatif.**
/// Pour tout Brouillon_Vente complet, le contenu rendu par la Popup_Confirmation
/// inclut le nom du produit, la quantité, le prix unitaire et le montant total.
///
/// **Validates: Requirements 4.2**
///
/// Cible sous test : la fonction **pure** [buildSaleSummaryContent] (couche
/// `presentation`) qui dérive un [SaleSummaryContent] (champs produit /
/// quantité / prix unitaire / total) d'un [SaleDraft]. Aucun widget, aucun effet
/// de bord, aucun réseau. Bibliothèque PBT : `glados` (≥ 100 itérations via
/// `ExploreConfig`).
///
/// Générateur intelligent : on construit des [SaleDraft] **complets** — tous les
/// `DraftField` renseignés (`present`), quantité strictement positive
/// (qty > 0), prix unitaire positif ou nul (price >= 0), devise variée couvrant
/// les deux échelles (0 et 2 décimales). Sur un brouillon complet, le total est
/// dérivé (`quantité × prix unitaire`) et donc lui aussi renseigné, ce qui rend
/// les quatre champs du récapitulatif présents.

/// Vocabulaire de noms de produits dictés (variés, non vides).
const List<String> _productVocabulary = [
  'robes',
  'perles wax',
  'colliers',
  'bracelets dorés',
  'pagnes',
  'chemises homme',
  'sacs',
  'foulards en soie',
  'boubous',
  'ceintures',
  'montres',
  'lampes solaires',
];

/// Cas généré : un Brouillon_Vente complet (tous champs renseignés).
class _CompleteDraftCase {
  const _CompleteDraftCase({
    required this.productName,
    required this.quantity,
    required this.unitPriceMinor,
    required this.currency,
    required this.productResolved,
  });

  final String productName;
  final int quantity; // > 0
  final int unitPriceMinor; // >= 0
  final Currency currency;
  final bool productResolved;

  /// Total attendu en unités mineures = quantité × prix unitaire.
  int get expectedTotalMinor => quantity * unitPriceMinor;

  /// Brouillon_Vente complet correspondant (tous les champs `present`).
  SaleDraft get draft => SaleDraft(
        productName: DraftField<String>.present(productName),
        quantity: DraftField<int>.present(quantity),
        unitPriceMinor: DraftField<int>.present(unitPriceMinor),
        currency: currency,
        rawTranscript: '$quantity $productName à $unitPriceMinor',
        productResolved: productResolved,
      );

  @override
  String toString() =>
      'SaleDraft(produit="$productName", qté=$quantity, '
      'pu=$unitPriceMinor ${currencyCode(currency)}, '
      'résolu=$productResolved)';
}

extension _CompleteDraftAny on Any {
  /// Quantité strictement positive (1..9 999).
  Generator<int> get draftQuantity => any.int.map((s) => 1 + (s.abs() % 9999));

  /// Prix unitaire (unités mineures) positif ou nul (0..100 000 000).
  Generator<int> get draftUnitPriceMinor =>
      any.int.map((s) => s.abs() % 100000001);

  Generator<String> get draftProductName => choose(_productVocabulary);

  Generator<Currency> get draftCurrency => choose(Currency.values);

  Generator<_CompleteDraftCase> get completeDraftCase => draftQuantity.bind(
        (qty) => draftUnitPriceMinor.bind(
          (price) => draftProductName.bind(
            (name) => draftCurrency.bind(
              (currency) => any.bool.map(
                (resolved) => _CompleteDraftCase(
                  productName: name,
                  quantity: qty,
                  unitPriceMinor: price,
                  currency: currency,
                  productResolved: resolved,
                ),
              ),
            ),
          ),
        ),
      );
}

void main() {
  Glados<_CompleteDraftCase>(
    any.completeDraftCase,
    ExploreConfig(numRuns: 200),
  ).test(
    'Feature: mobile-voice-first-ui, Property 8 — '
    'le récapitulatif rendu inclut produit, quantité, prix unitaire et total '
    'pour tout Brouillon_Vente complet (Validates: Requirements 4.2)',
    (testCase) {
      final draft = testCase.draft;

      // Précondition : le brouillon généré est bien complet.
      expect(
        draft.isComplete,
        isTrue,
        reason: 'le générateur doit produire un brouillon complet',
      );

      final content = buildSaleSummaryContent(draft);

      // 1) Le nom du produit est inclus dans le contenu rendu (R4.2).
      expect(
        content.product.value,
        contains(testCase.productName),
        reason: 'le récapitulatif doit inclure le nom du produit',
      );

      // 2) La quantité dictée est reflétée dans le contenu rendu (R4.2).
      expect(
        content.quantity.value,
        contains('${testCase.quantity}'),
        reason: 'le récapitulatif doit refléter la quantité',
      );

      // 3) Le prix unitaire est formaté via la logique monétaire partagée (R4.2).
      expect(
        content.unitPrice.value,
        formatMoney(testCase.unitPriceMinor, testCase.currency),
        reason: 'le prix unitaire doit être formaté via formatMoney',
      );

      // 4) Le total est formaté via la logique monétaire partagée (R4.2).
      expect(
        content.total.value,
        formatMoney(testCase.expectedTotalMinor, testCase.currency),
        reason: 'le total doit être formaté via formatMoney '
            '(quantité × prix unitaire)',
      );

      // 5) Aucun des quatre champs n'est signalé « à compléter » : sur un
      //    brouillon complet, produit/quantité/prix/total sont tous présents.
      expect(
        content.product.isMissing,
        isFalse,
        reason: 'le produit ne doit pas être manquant',
      );
      expect(
        content.quantity.isMissing,
        isFalse,
        reason: 'la quantité ne doit pas être manquante',
      );
      expect(
        content.unitPrice.isMissing,
        isFalse,
        reason: 'le prix unitaire ne doit pas être manquant',
      );
      expect(
        content.total.isMissing,
        isFalse,
        reason: 'le total ne doit pas être manquant',
      );
    },
  );
}
