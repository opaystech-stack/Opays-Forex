import 'package:glados/glados.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/voice_sale/domain/sale_draft.dart';
import 'package:opaysbiz/features/voice_sale/domain/summary_text.dart';

/// Test de propriété — Feature: mobile-voice-first-ui, Property 10.
///
/// **Property 10 : Texte de relecture vocale.**
/// Pour tout Brouillon_Vente complet, le texte fourni à `TtsProvider.speak`
/// (construit par [buildSaleSummarySpeech]) contient le produit, la quantité,
/// le prix unitaire et le total, et se termine par une invite de confirmation
/// en français ([confirmationPrompt]).
///
/// **Validates: Requirements 5.1, 5.2**
///
/// Cible sous test : [buildSaleSummarySpeech] (couche `data`/`domain`, fonction
/// **pure** : aucun effet de bord, déterministe). Bibliothèque PBT : `glados`
/// (≥ 100 itérations via `ExploreConfig`).
///
/// Générateur intelligent : on construit directement des [SaleDraft]
/// **complets** (les trois champs dictés présents), avec une quantité > 0 et un
/// prix unitaire ≥ 0 (pour que le total soit calculable), en variant la devise
/// sur les deux échelles d'unités mineures (0 décimale : XOF/XAF ; 2 décimales :
/// USD/CDF/NGN/GHS). Les montants attendus dans le texte sont formatés via
/// [formatMoney] — réutilisation de la logique monétaire partagée.

/// Vocabulaire de noms de produits dictés (mots simples, non vides).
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
];

extension _CompleteDraftAny on Any {
  /// Nom de produit dicté, non vide.
  Generator<String> get productName => choose(_productVocabulary);

  /// Quantité dictée strictement positive (1..999) — requise pour un total.
  Generator<int> get draftQuantity => any.int.map((s) => 1 + (s.abs() % 999));

  /// Prix unitaire dicté en unités mineures, ≥ 0 (0..100 000 000).
  Generator<int> get draftUnitPriceMinor =>
      any.int.map((s) => s.abs() % 100000001);

  /// Devise variée couvrant les deux échelles d'unités mineures.
  Generator<Currency> get draftCurrency => choose(Currency.values);

  /// Brouillon_Vente **complet** : les trois champs dictés présents.
  Generator<SaleDraft> get completeDraft => productName.bind(
        (name) => draftQuantity.bind(
          (qty) => draftUnitPriceMinor.bind(
            (price) => draftCurrency.map(
              (currency) => SaleDraft(
                productName: DraftField<String>.present(name),
                quantity: DraftField<int>.present(qty),
                unitPriceMinor: DraftField<int>.present(price),
                currency: currency,
                rawTranscript: '$qty $name à $price',
              ),
            ),
          ),
        ),
      );
}

void main() {
  Glados<SaleDraft>(
    any.completeDraft,
    ExploreConfig(numRuns: 200),
  ).test(
    'Feature: mobile-voice-first-ui, Property 10 — '
    'le texte de relecture contient produit, quantite, prix unitaire et total, '
    'et se termine par l invite de confirmation francaise '
    '(Validates: Requirements 5.1, 5.2)',
    (draft) {
      // Précondition du générateur : brouillon complet (sanity check).
      expect(
        draft.isComplete,
        isTrue,
        reason: 'le générateur doit produire des brouillons complets',
      );

      final speech = buildSaleSummarySpeech(draft);

      // Produit dicté présent dans le texte (R5.1).
      final productName = draft.productName.valueOrNull!;
      expect(
        speech,
        contains(productName),
        reason: 'le texte doit contenir le nom du produit',
      );

      // Quantité dictée présente dans le texte (R5.1).
      final quantity = draft.quantity.valueOrNull!;
      expect(
        speech,
        contains(quantity.toString()),
        reason: 'le texte doit contenir la quantité',
      );

      // Prix unitaire formaté présent dans le texte (R5.1).
      final unitPriceText =
          formatMoney(draft.unitPriceMinor.valueOrNull!, draft.currency);
      expect(
        speech,
        contains(unitPriceText),
        reason: 'le texte doit contenir le prix unitaire formaté',
      );

      // Total calculé et formaté présent dans le texte (R5.1).
      expect(
        draft.totalMinor.isPresent,
        isTrue,
        reason: 'un brouillon complet (qty>0, prix>=0) a un total calculable',
      );
      final totalText =
          formatMoney(draft.totalMinor.valueOrNull!, draft.currency);
      expect(
        speech,
        contains(totalText),
        reason: 'le texte doit contenir le montant total formaté',
      );

      // Le texte se termine par l'invite de confirmation française (R5.2).
      expect(
        speech.endsWith(confirmationPrompt),
        isTrue,
        reason: 'le texte doit se terminer par l invite de confirmation',
      );
    },
  );
}
