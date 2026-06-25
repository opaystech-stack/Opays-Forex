import 'package:glados/glados.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/voice_sale/domain/sale_draft.dart';

/// Test de propriété (PBT) — Feature: mobile-voice-first-ui, Property 9.
///
/// **Property 9 : Signalement exact des champs manquants.**
/// Pour TOUT `SaleDraft` (Brouillon_Vente), l'ensemble des champs signalés
/// « à compléter » (`SaleDraft.missingFields`) est **exactement** égal à
/// l'ensemble des champs non renseignés (`DraftField.missing()`) du brouillon —
/// parmi `productName`, `quantity`, `unitPriceMinor`.
///
/// **Validates: Requirements 4.7**
///
/// Cible sous test : `SaleDraft.missingFields` (couche domain, logique pure) —
/// fichier `lib/features/voice_sale/domain/sale_draft.dart`.
///
/// Bibliothèque PBT : `glados` (≥ 100 itérations via `ExploreConfig`). Le
/// générateur construit indépendamment chacun des trois champs comme
/// `present` ou `missing` (les 8 combinaisons présent/absent sont atteignables)
/// et tire des valeurs aléatoires pour les champs renseignés. L'ensemble
/// attendu de champs manquants est dérivé de la décision de construction
/// (drapeau `missing` du générateur), indépendamment de l'implémentation
/// testée — ce qui en fait un véritable oracle et non une tautologie.

/// Champ chaîne + drapeau « construit comme missing ».
typedef _StrFieldCase = (DraftField<String>, bool);

/// Champ entier + drapeau « construit comme missing ».
typedef _IntFieldCase = (DraftField<int>, bool);

/// Cas de test : un brouillon + l'ensemble (oracle) des clés réellement
/// construites comme `missing`.
class _DraftCase {
  const _DraftCase(this.draft, this.expectedMissing);

  final SaleDraft draft;
  final Set<String> expectedMissing;
}

/// Générateur d'un champ `productName` : `missing` ou `present(nom aléatoire)`.
Generator<_StrFieldCase> _productFieldGen() => any.combine2(
      any.choose(const [true, false]),
      any.choose(const ['robe', 'perles', 'tissu', 'sac', 'collier', 'pagne']),
      (bool missing, String name) => missing
          ? (const DraftField<String>.missing(), true)
          : (DraftField<String>.present(name), false),
    );

/// Générateur d'un champ entier (`quantity` / `unitPriceMinor`) :
/// `missing` ou `present(valeur aléatoire)`.
Generator<_IntFieldCase> _intFieldGen() => any.combine2(
      any.choose(const [true, false]),
      any.positiveInt,
      (bool missing, int value) => missing
          ? (const DraftField<int>.missing(), true)
          : (DraftField<int>.present(value), false),
    );

/// Générateur d'un `_DraftCase` : combine les trois champs indépendamment et
/// calcule l'ensemble oracle des champs manquants à partir des drapeaux de
/// construction (et non de `missingFields`).
Generator<_DraftCase> _draftCaseGen() => any.combine2(
      _productFieldGen(),
      any.combine2(
        _intFieldGen(),
        _intFieldGen(),
        (_IntFieldCase qty, _IntFieldCase price) => (qty, price),
      ),
      (_StrFieldCase prod, (_IntFieldCase, _IntFieldCase) qtyPrice) {
        final (qtyCase, priceCase) = qtyPrice;
        final draft = SaleDraft(
          productName: prod.$1,
          quantity: qtyCase.$1,
          unitPriceMinor: priceCase.$1,
          currency: Currency.cdf,
          rawTranscript: 'pbt',
        );
        final expectedMissing = <String>{
          if (prod.$2) 'productName',
          if (qtyCase.$2) 'quantity',
          if (priceCase.$2) 'unitPriceMinor',
        };
        return _DraftCase(draft, expectedMissing);
      },
    );

void main() {
  Glados<_DraftCase>(
    _draftCaseGen(),
    ExploreConfig(numRuns: 200),
  ).test(
    'Feature: mobile-voice-first-ui, Property 9 — missingFields == exactement '
    "l'ensemble des champs construits comme DraftField.missing() "
    '(Validates: Requirements 4.7)',
    (_DraftCase c) {
      final reported = c.draft.missingFields;

      // Égalité ensembliste exacte : les champs signalés « à compléter »
      // correspondent précisément aux champs non renseignés du brouillon.
      expect(reported.toSet(), c.expectedMissing);

      // Exactitude stricte : aucune duplication ni champ superflu (le nombre
      // d'éléments rapportés est exactement celui de l'ensemble attendu).
      expect(reported.length, c.expectedMissing.length);

      // Seules les trois clés canoniques peuvent apparaître.
      expect(
        reported.toSet().difference(
          const {'productName', 'quantity', 'unitPriceMinor'},
        ),
        isEmpty,
      );

      // Cohérence avec la complétude : aucun champ manquant <=> brouillon complet.
      expect(c.draft.isComplete, c.expectedMissing.isEmpty);
    },
  );
}
