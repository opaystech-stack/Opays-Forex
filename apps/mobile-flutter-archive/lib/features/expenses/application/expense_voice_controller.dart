import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../admin/stores/application/store_selector_controller.dart';
import '../../voice_sale/domain/voice_intent.dart';
import '../data/expense_repository.dart';
import '../domain/expense_draft_builder.dart';
import 'expense_controller.dart';
import 'expense_entry_state.dart';

/// ExpenseVoiceController — orchestrateur de la **saisie vocale** d'une Depense
/// via le Flux_Gatekeeper (R2), couche `application`.
///
/// Réutilise le patron voice-first (voix → brouillon → confirmation → commit)
/// en spécialisant uniquement la **construction du brouillon** par
/// l'[ExpenseDraftBuilder] (R2.2). Le Brouillon_Depense produit vit **en
/// mémoire uniquement** (R2.7) ; il n'est persisté qu'après une confirmation
/// **explicite**, tactile ([confirm]) ou vocale ([onConfirmationTranscript]),
/// jamais autrement (R2.4). L'annulation abandonne le brouillon (R2.6).
class ExpenseVoiceController extends ExpenseEntryController {
  /// Construit l'orchestrateur de saisie vocale.
  ///
  /// [draftBuilder] convertit la transcription française en Brouillon_Depense
  /// (réutilisé, jamais recréé) ; [intentRecognizer] reconnaît les commandes de
  /// contrôle vocal (« confirmer », « annuler », « corriger ») pour la
  /// confirmation/annulation vocale (R2.4).
  ExpenseVoiceController({
    required super.repository,
    required super.scopeOf,
    required super.defaultCurrency,
    ExpenseDraftBuilder? draftBuilder,
    IntentRecognizer intentRecognizer = const IntentRecognizer(),
  })  : _draftBuilder =
            draftBuilder ?? ExpenseDraftBuilder(defaultCurrency: defaultCurrency),
        _intentRecognizer = intentRecognizer;

  final ExpenseDraftBuilder _draftBuilder;
  final IntentRecognizer _intentRecognizer;

  /// Message FR affiché lorsqu'une dictée est vide ou non exploitable (R2.2).
  static const String emptyTranscriptMessage =
      'Je n’ai pas compris la dépense, réessayez.';

  /// Aide FR listant les commandes vocales disponibles à la confirmation.
  static const String voiceCommandsHelpMessage =
      'Dites : « confirmer », « annuler » ou « corriger ».';

  /// Construit un Brouillon_Depense à partir de la transcription finalisée
  /// (R2.1, R2.2).
  ///
  /// Le montant, la devise, la Categorie_Depense et la description sont extraits
  /// lorsqu'ils sont présents dans la parole ; tout champ absent reste « à
  /// compléter » (R2.8). Une transcription vide/blanche ne produit aucun
  /// brouillon et affiche un message FR (aucune persistance). Le brouillon
  /// produit attend une confirmation explicite (R2.4, R2.7).
  void submitTranscript(String transcript) {
    final draft = _draftBuilder.build(transcript);
    if (draft == null) {
      state = const ExpenseEntryState(message: emptyTranscriptMessage);
      return;
    }
    setDraft(draft);
  }

  /// Transcription reçue **pendant la confirmation** : mappe l'Intent_Vocal
  /// reconnu sur l'action équivalente (R2.4).
  ///
  /// « confirmer » ⇒ [confirm] (persistance après confirmation explicite,
  /// R2.5) ; « annuler » ⇒ [cancel] (abandon, R2.6) ; sinon l'état est laissé
  /// inchangé et une aide FR est affichée (jamais de persistance implicite).
  /// Sans brouillon, l'appel est ignoré.
  Future<void> onConfirmationTranscript(String transcript) async {
    final draft = state.draft;
    if (draft == null) return;
    switch (_intentRecognizer.recognize(transcript)) {
      case VoiceIntent.confirmer:
        await confirm();
      case VoiceIntent.annuler:
        cancel();
      case VoiceIntent.corriger:
      case VoiceIntent.aucun:
        // Aucune commande de validation reconnue : brouillon conservé en
        // mémoire (R2.7), aucune persistance, on affiche seulement l'aide.
        state = ExpenseEntryState(
          phase: ExpenseEntryPhase.editing,
          draft: draft,
          message: voiceCommandsHelpMessage,
        );
    }
  }
}

/// Provider du [ExpenseVoiceController] (saisie vocale). `autoDispose` : le
/// brouillon en mémoire est libéré en quittant l'écran (R2.7).
final expenseVoiceControllerProvider =
    StateNotifierProvider.autoDispose<ExpenseVoiceController, ExpenseEntryState>(
  (ref) {
    final defaultCurrency = ref.watch(expenseDefaultCurrencyProvider);
    return ExpenseVoiceController(
      repository: ref.watch(expenseRepositoryProvider),
      scopeOf: () => ref.read(tenantScopeProvider),
      defaultCurrency: defaultCurrency,
    );
  },
);
