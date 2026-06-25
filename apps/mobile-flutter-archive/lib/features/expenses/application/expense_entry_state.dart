import 'package:flutter/foundation.dart';

import '../../../domain/money.dart';
import '../../voice_sale/domain/sale_draft.dart' show DraftField;
import '../domain/depense.dart';
import '../domain/expense_category.dart';
import '../domain/expense_draft.dart';
import '../domain/expense_validator.dart';

/// Phase courante d'un parcours de saisie de Depense (vocal, OCR, tactile).
///
/// Le brouillon vit **en mémoire uniquement** tant qu'il n'est pas confirmé
/// (R2.7) : seules les phases [ExpenseEntryPhase.saved] traduisent une
/// persistance effective dans le Stockage_Local (R2.5).
enum ExpenseEntryPhase {
  /// État initial : aucun brouillon en cours.
  idle,

  /// Extraction OCR en cours (non bloquante, R3.1) : aucun brouillon affiché.
  working,

  /// Hors réseau : la demande OCR a été placée en File_OCR persistante et un
  /// message FR non bloquant est affiché (R3.4).
  offlineQueued,

  /// Un Brouillon_Depense est en mémoire et attend une **confirmation
  /// explicite** (tactile ou vocale) avant persistance (R2.4, R2.7, R3.8).
  editing,

  /// La Depense a été persistée localement après confirmation explicite (R2.5).
  saved,
}

/// État **immuable** d'un contrôleur de saisie de Depense.
///
/// Ne contient jamais de donnée sensible : seulement la phase courante, le
/// Brouillon_Depense en mémoire (le cas échéant), les erreurs de validation de
/// champ (champ + message FR) et un message FR destiné à l'utilisateur.
@immutable
class ExpenseEntryState {
  /// Construit un état de saisie de Depense.
  const ExpenseEntryState({
    this.phase = ExpenseEntryPhase.idle,
    this.draft,
    this.errors = const <ExpenseFieldError>[],
    this.message,
    this.savedDepense,
  });

  /// État initial (aucun brouillon, aucune erreur).
  static const ExpenseEntryState initial = ExpenseEntryState();

  /// Phase courante du parcours.
  final ExpenseEntryPhase phase;

  /// Brouillon_Depense en mémoire (R2.7), `null` hors d'une saisie en cours.
  final ExpenseDraft? draft;

  /// Erreurs de validation de champ (champ + message FR), conservées tant que
  /// la saisie reste invalide (R1.7, R1.8, R1.9, R4.5).
  final List<ExpenseFieldError> errors;

  /// Message FR destiné à l'utilisateur (échec local, hors réseau, dictée non
  /// comprise…), sinon `null`.
  final String? message;

  /// La Depense persistée après une confirmation réussie (R2.5), sinon `null`.
  final Depense? savedDepense;

  /// `true` lorsqu'un Brouillon_Depense est présent en mémoire.
  bool get hasDraft => draft != null;

  /// `true` lorsqu'un brouillon attend une confirmation explicite (R2.4).
  bool get isAwaitingConfirmation =>
      phase == ExpenseEntryPhase.editing && draft != null;

  /// `true` pendant une extraction OCR en cours (afficher un indicateur non
  /// bloquant).
  bool get isWorking => phase == ExpenseEntryPhase.working;

  /// `true` une fois la Depense persistée localement (R2.5).
  bool get isSaved => phase == ExpenseEntryPhase.saved;

  /// `true` si la dernière tentative a échoué la validation métier (R1.7–R1.9).
  bool get hasFieldErrors => errors.isNotEmpty;

  /// Première erreur concernant [field], ou `null` si ce champ est valide.
  ExpenseFieldError? errorFor(ExpenseField field) {
    for (final error in errors) {
      if (error.field == field) return error;
    }
    return null;
  }

  /// État « édition » portant un [draft] en attente de confirmation explicite.
  ExpenseEntryState editing(ExpenseDraft draft, {String? message}) =>
      ExpenseEntryState(
        phase: ExpenseEntryPhase.editing,
        draft: draft,
        message: message,
      );

  @override
  bool operator ==(Object other) =>
      other is ExpenseEntryState &&
      other.phase == phase &&
      other.draft == draft &&
      listEquals(other.errors, errors) &&
      other.message == message &&
      other.savedDepense == savedDepense;

  @override
  int get hashCode => Object.hash(
        phase,
        draft,
        Object.hashAll(errors),
        message,
        savedDepense,
      );
}

/// Construit un Brouillon_Depense **vide** (tous champs « à compléter »,
/// R2.8 / R3.5) dans la [currency] par défaut du magasin, point de départ d'une
/// saisie tactile ou d'une complétion manuelle.
ExpenseDraft emptyExpenseDraft(Currency currency) => ExpenseDraft(
      amountMinor: const DraftField<int>.missing(),
      currency: currency,
      category: const DraftField<ExpenseCategory>.missing(),
      description: const DraftField<String>.missing(),
      supplier: const DraftField<String>.missing(),
    );
