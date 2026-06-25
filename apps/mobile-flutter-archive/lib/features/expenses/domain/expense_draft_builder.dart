import '../../../domain/money.dart';
import '../../voice_sale/domain/sale_draft.dart';
import '../../voice_sale/domain/sale_draft_builder.dart';
import 'expense_category.dart';
import 'expense_draft.dart';

/// ExpenseDraftBuilder — conversion **pure** d'une transcription vocale
/// française en [ExpenseDraft] (Brouillon_Depense), Requirements 2.2 / 2.8.
///
/// ## Rôle
/// Lorsque la dictée d'une dépense est finalisée (R2.2), l'orchestrateur passe
/// le texte brut à ce constructeur. Le résultat est un [ExpenseDraft] **en
/// mémoire uniquement** (R2.7) qui devra franchir la Popup_Confirmation avant
/// toute persistance. Aucune persistance, aucun réseau : la logique est
/// totalement déterministe et testable par propriétés.
///
/// ## Réutilisation (aucune duplication — design, principe 1)
/// La tokenisation, la détection des nombres (chiffres ou toutes lettres) et la
/// détection de devise sont **intégralement déléguées** au [SaleDraftBuilder]
/// existant : `ExpenseDraftBuilder` construit un [SaleDraft] intermédiaire puis
/// en dérive le montant et la devise de la Depense. Aucune logique de
/// tokenisation/nombre/devise n'est réécrite ici.
///
/// La seule logique **propre aux dépenses** ajoutée est un classifieur de
/// [ExpenseCategory] par mots-clés français (« transport », « loyer »,
/// « électricité », « salaires », « marchandise »…).
///
/// ## Champs extraits
/// Pour une phrase comme « j'ai payé cinq dollars pour le transport » :
/// - **montant** : le nombre rattaché à une devise/marqueur de prix (`5` →
///   `500` unités mineures en USD), via le [SaleDraftBuilder] ;
/// - **devise** : détectée dans la dictée (« dollars » → USD), sinon
///   [defaultCurrency] ;
/// - **catégorie** : déduite des mots-clés (« transport » → transport).
///
/// Tout champ absent de la dictée reste [DraftField.missing] (« à compléter ») :
/// un brouillon partiel est produit sans bloquer le flux (R2.8). En particulier,
/// si aucune [ExpenseCategory] n'est reconnue, la catégorie est **manquante**
/// (à compléter, R2.8) — elle n'est jamais forcée à une valeur par défaut.
/// **Seule** une transcription vide ou blanche ne produit **aucun** brouillon
/// (`null`).
class ExpenseDraftBuilder {
  /// Construit un constructeur de brouillon de dépense.
  ///
  /// [defaultCurrency] s'applique lorsqu'aucune devise n'est dictée (RDC : CDF).
  /// Le [SaleDraftBuilder] interne est configuré avec la même devise par défaut
  /// afin que la détection de devise reste cohérente.
  ExpenseDraftBuilder({this.defaultCurrency = Currency.cdf})
      : _saleBuilder = SaleDraftBuilder(defaultCurrency: defaultCurrency);

  /// Devise utilisée si aucune n'est reconnue dans la dictée.
  final Currency defaultCurrency;

  /// Délégué de tokenisation / détection nombre+devise (réutilisation).
  final SaleDraftBuilder _saleBuilder;

  /// Construit un [ExpenseDraft] depuis [transcript].
  ///
  /// Retourne `null` si [transcript] est vide ou ne contient que des espaces —
  /// aucun brouillon n'est alors créé. Sinon, retourne un brouillon dont chaque
  /// champ reconnu est `present` et chaque champ absent `missing`
  /// (« à compléter », R2.8).
  ExpenseDraft? build(String transcript) {
    if (transcript.trim().isEmpty) return null;

    // Délégation : tokenisation + détection nombre + détection devise.
    final sale = _saleBuilder.build(transcript);
    final currency = sale?.currency ?? defaultCurrency;

    return ExpenseDraft(
      amountMinor: _amountField(sale, currency),
      currency: currency,
      category: _categoryField(transcript),
      // La description et le fournisseur ne sont pas extraits de façon fiable de
      // la parole : restent « à compléter » (R2.8). rawTranscript assure la
      // traçabilité.
      description: const DraftField<String>.missing(),
      supplier: const DraftField<String>.missing(),
      rawTranscript: transcript,
    );
  }

  // --- Montant ---------------------------------------------------------------

  /// Dérive le montant de la Depense (unités mineures) à partir du [SaleDraft]
  /// produit par le délégué.
  ///
  /// Pour une dépense, le nombre porteur de sens est l'unique montant dicté :
  /// - s'il est rattaché à une devise ou à un marqueur de prix, le
  ///   [SaleDraftBuilder] l'a déjà converti en unités mineures via
  ///   `unitPriceMinor` → on le reprend tel quel ;
  /// - sinon (nombre isolé sans devise), le [SaleDraftBuilder] l'a interprété
  ///   comme une quantité en unités **majeures** → on le convertit en unités
  ///   mineures selon la devise.
  ///
  /// Champ absent ⇒ `missing` (« à compléter », R2.8).
  DraftField<int> _amountField(SaleDraft? sale, Currency currency) {
    if (sale == null) return const DraftField<int>.missing();

    final priceMinor = sale.unitPriceMinor.valueOrNull;
    if (priceMinor != null && priceMinor > 0) {
      return DraftField<int>.present(priceMinor);
    }

    final spokenMajor = sale.quantity.valueOrNull;
    if (spokenMajor != null && spokenMajor > 0) {
      final scale = _pow10(minorUnitDigits(currency));
      return DraftField<int>.present(spokenMajor * scale);
    }

    return const DraftField<int>.missing();
  }

  // --- Catégorie -------------------------------------------------------------

  /// Classe la [ExpenseCategory] par mots-clés français.
  ///
  /// Parcourt les jetons normalisés (minuscules, sans accents) de gauche à
  /// droite et retourne la première catégorie dont un mot-clé est reconnu, de
  /// façon déterministe. Si aucun mot-clé n'est reconnu, la catégorie reste
  /// `missing` (« à compléter », R2.8) — jamais forcée à une valeur par défaut.
  DraftField<ExpenseCategory> _categoryField(String transcript) {
    for (final token in _keywordTokens(transcript)) {
      final category = _categoryKeywords[token];
      if (category != null) {
        return DraftField<ExpenseCategory>.present(category);
      }
    }
    return const DraftField<ExpenseCategory>.missing();
  }

  /// Jetons normalisés pour la classification par mots-clés : minuscules,
  /// accents retirés, séparés sur tout caractère non alphanumérique.
  static List<String> _keywordTokens(String input) {
    final lower = input.toLowerCase();
    final buffer = StringBuffer();
    for (final rune in lower.runes) {
      buffer.write(_stripAccent(String.fromCharCode(rune)));
    }
    return buffer
        .toString()
        .split(RegExp('[^a-z0-9]+'))
        .where((t) => t.isNotEmpty)
        .toList(growable: false);
  }

  static int _pow10(int digits) {
    var result = 1;
    for (var i = 0; i < digits; i++) {
      result *= 10;
    }
    return result;
  }

  static String _stripAccent(String char) {
    const map = {
      'à': 'a', 'â': 'a', 'ä': 'a',
      'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e',
      'î': 'i', 'ï': 'i',
      'ô': 'o', 'ö': 'o',
      'ù': 'u', 'û': 'u', 'ü': 'u',
      'ç': 'c',
    };
    return map[char] ?? char;
  }

  /// Lexique de classification : mot-clé normalisé → [ExpenseCategory].
  ///
  /// Volontairement restreint à des termes non ambigus afin d'éviter les
  /// collisions avec des verbes courants (« payé » → « paye » n'est pas un
  /// mot-clé de salaire).
  static const Map<String, ExpenseCategory> _categoryKeywords = {
    // transport
    'transport': ExpenseCategory.transport,
    'transports': ExpenseCategory.transport,
    'taxi': ExpenseCategory.transport,
    'bus': ExpenseCategory.transport,
    'moto': ExpenseCategory.transport,
    'carburant': ExpenseCategory.transport,
    'essence': ExpenseCategory.transport,
    'deplacement': ExpenseCategory.transport,
    'deplacements': ExpenseCategory.transport,
    'peage': ExpenseCategory.transport,
    // loyer
    'loyer': ExpenseCategory.loyer,
    'loyers': ExpenseCategory.loyer,
    'location': ExpenseCategory.loyer,
    'bail': ExpenseCategory.loyer,
    // electricite
    'electricite': ExpenseCategory.electricite,
    'electrique': ExpenseCategory.electricite,
    'courant': ExpenseCategory.electricite,
    'energie': ExpenseCategory.electricite,
    'snel': ExpenseCategory.electricite,
    // salaires
    'salaire': ExpenseCategory.salaires,
    'salaires': ExpenseCategory.salaires,
    'employe': ExpenseCategory.salaires,
    'employes': ExpenseCategory.salaires,
    // achat marchandise
    'marchandise': ExpenseCategory.achatMarchandise,
    'marchandises': ExpenseCategory.achatMarchandise,
    'stock': ExpenseCategory.achatMarchandise,
    'approvisionnement': ExpenseCategory.achatMarchandise,
    'fourniture': ExpenseCategory.achatMarchandise,
    'fournitures': ExpenseCategory.achatMarchandise,
  };
}
