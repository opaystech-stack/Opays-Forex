import 'package:flutter/foundation.dart' show protected;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/tenant_scope.dart';
import '../../../domain/money.dart';
import '../../admin/stores/application/store_selector_controller.dart';
import '../../voice_sale/domain/sale_draft.dart' show DraftField;
import '../data/expense_repository.dart';
import '../domain/expense_category.dart';
import '../domain/expense_draft.dart';
import 'expense_entry_state.dart';

/// Devise par défaut du Module_Depenses (RDC).
///
/// Faute de devise portée par l'entité `Store`, la devise par défaut du magasin
/// retombe sur le franc congolais (CDF), cohérente avec le `SaleDraftBuilder` et
/// l'`ExpenseDraftBuilder`. Substituable via [expenseDefaultCurrencyProvider].
const Currency kExpenseDefaultCurrency = Currency.cdf;

/// Provider de la devise par défaut appliquée aux nouveaux Brouillon_Depense
/// (saisie tactile, mapping OCR). Surchargé si une devise par magasin est
/// introduite ultérieurement.
final expenseDefaultCurrencyProvider = Provider<Currency>(
  (ref) => kExpenseDefaultCurrency,
);

/// ExpenseEntryController — base **commune** des trois modes de saisie d'une
/// Depense (tactile, vocal, OCR), couche `application` (R2, R3).
///
/// Centralise l'invariant non négociable du Module_Depenses : un
/// Brouillon_Depense vit **en mémoire uniquement** (R2.7) et n'est persisté
/// qu'après une **confirmation explicite** (tactile via [confirm] ou vocale via
/// le sous-type vocal) — jamais autrement (R2.4, R3.8). L'annulation
/// ([cancel]) abandonne le brouillon sans laisser de trace (R2.6).
///
/// Tous les modes convergent vers l'unique point de persistance
/// [ExpenseRepository.save] (offline-first : écriture locale d'abord puis
/// File_Sync, R1). Le contrôleur ne lève jamais : un refus de validation ou un
/// échec d'écriture locale est reflété dans l'état (erreurs de champ FR ou
/// message FR), les valeurs saisies étant conservées (R1.7–R1.10).
abstract class ExpenseEntryController extends StateNotifier<ExpenseEntryState> {
  /// Construit un contrôleur de saisie de Depense.
  ///
  /// [repository] est l'unique point de persistance offline-first ; [scopeOf]
  /// résout paresseusement la portée d'isolation courante (Tenant authentifié +
  /// Boutique_Active) au moment de l'enregistrement ; [defaultCurrency] est la
  /// devise par défaut du magasin appliquée aux nouveaux brouillons.
  ExpenseEntryController({
    required ExpenseRepository repository,
    required TenantScope Function() scopeOf,
    required Currency defaultCurrency,
  })  : _repository = repository,
        _scopeOf = scopeOf,
        _defaultCurrency = defaultCurrency,
        super(ExpenseEntryState.initial);

  final ExpenseRepository _repository;
  final TenantScope Function() _scopeOf;
  final Currency _defaultCurrency;

  /// Devise par défaut du magasin appliquée aux nouveaux Brouillon_Depense.
  Currency get defaultCurrency => _defaultCurrency;

  /// Résout paresseusement la portée d'isolation courante (Tenant authentifié +
  /// Boutique_Active) au moment de l'appel. Exposé aux sous-types (mode OCR) qui
  /// doivent attribuer `tenantId`/`storeId` à une demande File_OCR (R20.5).
  @protected
  TenantScope currentScope() => _scopeOf();

  // --- Édition en mémoire du brouillon (R2.7) --------------------------------

  /// Renseigne le montant (unités mineures) du brouillon courant en mémoire.
  ///
  /// `null` ⇒ champ « à compléter » (R3.5). La saisie n'est jamais persistée ici
  /// (R2.7) : elle ne fait que mettre à jour le brouillon affiché.
  void setAmountMinor(int? amountMinor) {
    _mutateDraft(
      (draft) => draft.copyWith(
        amountMinor: amountMinor == null
            ? const DraftField<int>.missing()
            : DraftField<int>.present(amountMinor),
      ),
    );
  }

  /// Sélectionne la devise du brouillon courant (R4.1).
  void setCurrency(Currency currency) {
    _mutateDraft((draft) => draft.copyWith(currency: currency));
  }

  /// Sélectionne la Categorie_Depense du brouillon courant (R4.2).
  void selectCategory(ExpenseCategory category) {
    _mutateDraft(
      (draft) =>
          draft.copyWith(category: DraftField<ExpenseCategory>.present(category)),
    );
  }

  /// Renseigne la description du brouillon courant (R4.1).
  ///
  /// Une description vide/blanche est traitée comme « à compléter ».
  void setDescription(String description) {
    final trimmed = description.trim();
    _mutateDraft(
      (draft) => draft.copyWith(
        description: trimmed.isEmpty
            ? const DraftField<String>.missing()
            : DraftField<String>.present(description),
      ),
    );
  }

  // --- Confirmation / annulation (R2.4, R2.5, R2.6, R3.8) --------------------

  /// Confirmation **explicite** (tactile, R2.4) : persiste le Brouillon_Depense
  /// courant en Depense via [ExpenseRepository.save] (R2.5).
  ///
  /// Point d'entrée **unique** de persistance, partagé par les trois modes : la
  /// validation métier est appliquée par le repository (R1.7–R1.9). En cas de
  /// refus, le brouillon et les valeurs saisies sont **conservés** (erreurs de
  /// champ FR ou message FR), rien n'est persisté ni enfilé en File_Sync. Sans
  /// brouillon, l'appel est ignoré (aucune persistance sans confirmation,
  /// R3.8).
  Future<void> confirm() async {
    final draft = state.draft;
    if (draft == null) return;

    final result = await _repository.save(draft, _scopeOf());
    if (result.isSuccess) {
      // Succès : brouillon consommé, état de confirmation persistée (R2.5).
      state = ExpenseEntryState(
        phase: ExpenseEntryPhase.saved,
        savedDepense: result.depense,
      );
      return;
    }
    if (result.isInvalid) {
      // Refus de validation (R1.7–R1.9) : brouillon et valeurs conservés.
      state = ExpenseEntryState(
        phase: ExpenseEntryPhase.editing,
        draft: draft,
        errors: result.errors,
      );
      return;
    }
    // Échec d'écriture locale ou portée incomplète (R1.10) : message FR,
    // brouillon conservé, aucune entrée File_Sync.
    state = ExpenseEntryState(
      phase: ExpenseEntryPhase.editing,
      draft: draft,
      message: result.message,
    );
  }

  /// Annulation (R2.6) : abandonne le Brouillon_Depense courant sans le
  /// persister et revient à l'état initial, sans laisser de trace (R2.7).
  void cancel() {
    state = ExpenseEntryState.initial;
  }

  // --- Internes --------------------------------------------------------------

  /// Met à jour le brouillon courant en mémoire (le crée s'il est absent) et
  /// repasse en phase d'édition, en effaçant les erreurs/messages précédents.
  void _mutateDraft(ExpenseDraft Function(ExpenseDraft draft) update) {
    final current = state.draft ?? emptyExpenseDraft(_defaultCurrency);
    state = ExpenseEntryState(
      phase: ExpenseEntryPhase.editing,
      draft: update(current),
    );
  }

  /// Installe [draft] comme brouillon courant en attente de confirmation
  /// explicite (R2.4), avec un [message] FR optionnel. Réservé aux sous-types
  /// (saisie vocale, mapping OCR) pour amorcer l'édition.
  void setDraft(ExpenseDraft draft, {String? message}) {
    state = ExpenseEntryState(
      phase: ExpenseEntryPhase.editing,
      draft: draft,
      message: message,
    );
  }
}

/// ExpenseController — orchestrateur de la **saisie tactile** d'une Depense
/// (formulaire ultra-simple, R4), couche `application`.
///
/// Démarre un Brouillon_Depense vide en mémoire ([beginManualEntry]), édité
/// champ par champ via les méthodes héritées ([setAmountMinor], [setCurrency],
/// [selectCategory], [setDescription]), puis confirmé ([confirm]) ou annulé
/// ([cancel]). Aucune persistance n'a lieu avant la confirmation explicite
/// (R2.7) ; la validation métier est appliquée à la confirmation (R4.5).
class ExpenseController extends ExpenseEntryController {
  /// Construit l'orchestrateur de saisie tactile.
  ExpenseController({
    required super.repository,
    required super.scopeOf,
    required super.defaultCurrency,
  });

  /// Ouvre la saisie manuelle : installe un Brouillon_Depense vide (tous champs
  /// « à compléter ») dans la devise par défaut du magasin (R4.1).
  void beginManualEntry() {
    state = ExpenseEntryState(
      phase: ExpenseEntryPhase.editing,
      draft: emptyExpenseDraft(defaultCurrency),
    );
  }
}

/// Provider du [ExpenseController] (saisie tactile). `autoDispose` : le
/// brouillon en mémoire est libéré en quittant l'écran (R2.7).
final expenseControllerProvider =
    StateNotifierProvider.autoDispose<ExpenseController, ExpenseEntryState>(
  (ref) => ExpenseController(
    repository: ref.watch(expenseRepositoryProvider),
    scopeOf: () => ref.read(tenantScopeProvider),
    defaultCurrency: ref.watch(expenseDefaultCurrencyProvider),
  ),
);
