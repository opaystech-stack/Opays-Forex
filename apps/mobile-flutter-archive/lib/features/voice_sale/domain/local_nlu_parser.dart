import '../../../domain/money.dart';
import '../../expenses/domain/expense_draft.dart';
import '../../expenses/domain/expense_draft_builder.dart';
import 'sale_draft.dart';
import 'sale_draft_builder.dart';
import 'voice_intent.dart';

/// VoiceDraft — résultat **on-device** du `Parser_NLU_Local` : un
/// Brouillon_Vente ([VoiceSaleDraft]) **ou** un Brouillon_Depense
/// ([VoiceExpenseDraft]) produit sans réseau (Requirements 18.3, 18.6).
///
/// Type scellé (Dart 3) : exhaustif et sans persistance. Le brouillon porté vit
/// en mémoire uniquement, conformément au pattern Gatekeeper.
sealed class VoiceDraft {
  const VoiceDraft();
}

/// Brouillon_Vente produit localement (mode vente).
final class VoiceSaleDraft extends VoiceDraft {
  /// Construit un résultat de type vente.
  const VoiceSaleDraft(this.draft);

  /// Le Brouillon_Vente immuable (en mémoire uniquement).
  final SaleDraft draft;
}

/// Brouillon_Depense produit localement (mode dépense).
final class VoiceExpenseDraft extends VoiceDraft {
  /// Construit un résultat de type dépense.
  const VoiceExpenseDraft(this.draft);

  /// Le Brouillon_Depense immuable (en mémoire uniquement).
  final ExpenseDraft draft;
}

/// LocalNluParser — Parser_NLU_Local : compréhension du langage **sur
/// l'appareil**, en français, sans aucun réseau (Requirement 18).
///
/// ## Réutilisation (aucune duplication — design, principe 1)
/// Le parser est une **façade** qui compose les composants NLU existants, sans
/// en réécrire la logique (R18.3) :
/// - [IntentRecognizer] : reconnaissance des commandes de contrôle
///   (« confirmer », « annuler », « corriger »), réexposée via
///   [recognizeIntent] pour la poursuite du Flux_Gatekeeper (R18.5) ;
/// - [SaleDraftBuilder] : construction d'un Brouillon_Vente à partir de la
///   parole ;
/// - [ExpenseDraftBuilder] : construction d'un Brouillon_Depense (qui délègue
///   lui-même au [SaleDraftBuilder] pour la tokenisation/nombre/devise).
///
/// ## Garantie de brouillon (R18.6)
/// [parse] est **totale** : elle retourne **toujours** un [VoiceDraft], y
/// compris pour une transcription vide ou non reconnue (auquel cas un
/// Brouillon_Vente entièrement « à compléter » est produit). Une commande
/// vocale aboutit donc toujours à un brouillon local, sans réseau et sans
/// message bloquant (R18.4).
///
/// ## Classification vente / dépense
/// La classification est **déterministe** et fondée sur des mots-clés français
/// normalisés (minuscules, sans accents) : une transcription est traitée comme
/// une dépense si elle contient un signal de dépense (« payé », « loyer »,
/// « transport », « facture »…) **et** aucun signal de vente (« vends »,
/// « vente »…). Sinon, le mode **vente** s'applique par défaut (action vocale
/// principale).
class LocalNluParser {
  /// Construit un Parser_NLU_Local.
  ///
  /// Les collaborateurs réutilisés sont injectables (tests, devise par défaut du
  /// magasin) ; à défaut, ils sont créés avec la [defaultCurrency] fournie afin
  /// que la détection de devise reste cohérente entre vente et dépense.
  LocalNluParser({
    this.intentRecognizer = const IntentRecognizer(),
    SaleDraftBuilder? saleDraftBuilder,
    ExpenseDraftBuilder? expenseDraftBuilder,
    Currency defaultCurrency = Currency.cdf,
  })  : _saleDraftBuilder =
            saleDraftBuilder ?? SaleDraftBuilder(defaultCurrency: defaultCurrency),
        _expenseDraftBuilder = expenseDraftBuilder ??
            ExpenseDraftBuilder(defaultCurrency: defaultCurrency),
        _defaultCurrency = defaultCurrency;

  /// Reconnaisseur d'Intent_Vocal réutilisé pour la phase de confirmation
  /// (R18.3, R18.5) — exposé via [recognizeIntent].
  final IntentRecognizer intentRecognizer;

  final SaleDraftBuilder _saleDraftBuilder;
  final ExpenseDraftBuilder _expenseDraftBuilder;
  final Currency _defaultCurrency;

  /// Produit un [VoiceDraft] local à partir de [transcript] (R18.3, R18.6).
  ///
  /// Fonction **totale** : retourne toujours un brouillon. Une transcription de
  /// dépense bien formée produit un [VoiceExpenseDraft] ; sinon un
  /// [VoiceSaleDraft]. Une transcription vide ou non exploitable produit un
  /// [VoiceSaleDraft] entièrement « à compléter » (garantie R18.6).
  VoiceDraft parse(String transcript) {
    if (_looksLikeExpense(transcript)) {
      final expense = _expenseDraftBuilder.build(transcript);
      if (expense != null) return VoiceExpenseDraft(expense);
    }

    final sale = _saleDraftBuilder.build(transcript);
    if (sale != null) return VoiceSaleDraft(sale);

    // Garantie de brouillon (R18.6) : même vide/non reconnue, la commande
    // vocale aboutit à un brouillon local entièrement « à compléter ».
    return VoiceSaleDraft(_emptySaleDraft(transcript));
  }

  /// Reconnaît la commande de contrôle ([VoiceIntent]) présente dans
  /// [transcript], en déléguant à l'[IntentRecognizer] existant (R18.3).
  ///
  /// Sert à poursuivre le Flux_Gatekeeper jusqu'à la Popup_Confirmation (R18.5)
  /// à partir d'un brouillon produit localement.
  VoiceIntent recognizeIntent(String transcript) =>
      intentRecognizer.recognize(transcript);

  // --- Internes --------------------------------------------------------------

  /// Brouillon_Vente entièrement « à compléter », porteur du transcript brut.
  SaleDraft _emptySaleDraft(String transcript) => SaleDraft(
        productName: const DraftField<String>.missing(),
        quantity: const DraftField<int>.missing(),
        unitPriceMinor: const DraftField<int>.missing(),
        currency: _defaultCurrency,
        rawTranscript: transcript,
      );

  /// `true` si [transcript] porte un signal de dépense et aucun signal de vente.
  bool _looksLikeExpense(String transcript) {
    final tokens = _normalizeTokens(transcript).toSet();
    if (tokens.isEmpty) return false;
    final hasExpenseSignal = tokens.any(_expenseKeywords.contains);
    final hasSaleSignal = tokens.any(_saleKeywords.contains);
    return hasExpenseSignal && !hasSaleSignal;
  }

  /// Jetons normalisés : minuscules, accents retirés, découpe sur tout caractère
  /// non alphanumérique (cohérent avec `IntentRecognizer`/`SaleDraftBuilder`).
  static List<String> _normalizeTokens(String input) {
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

  /// Signaux de **dépense** : verbes/noms de charge + mots-clés de catégorie.
  ///
  /// Tous les mots-clés sont déjà **normalisés** (sans accents) car ils sont
  /// comparés à des jetons de-accentués par [_normalizeTokens].
  static const Set<String> _expenseKeywords = {
    // Verbes / noms de charge
    'depense', 'depenses', 'depenser',
    'paye', 'payer', 'paie', 'payee', 'payes',
    'regle', 'regler', 'reglee',
    'facture', 'factures',
    'charge', 'charges', 'frais',
    'achat', 'achats', 'achete', 'acheter',
    // Catégories (cf. ExpenseDraftBuilder)
    'transport', 'transports', 'taxi', 'bus', 'moto', 'carburant', 'essence',
    'deplacement', 'deplacements', 'peage',
    'loyer', 'loyers', 'location', 'bail',
    'electricite', 'electrique', 'courant', 'energie', 'snel',
    'salaire', 'salaires', 'employe', 'employes',
    'marchandise', 'marchandises', 'stock', 'approvisionnement',
    'fourniture', 'fournitures',
  };

  /// Signaux de **vente** : prioritaires pour ne pas classer une vente en
  /// dépense (« je vends » l'emporte sur un éventuel mot ambigu).
  static const Set<String> _saleKeywords = {
    'vends', 'vendre', 'vendu', 'vendue', 'vend', 'vendons', 'vente', 'ventes',
    'encaisse', 'encaisser', 'encaissement',
  };
}
