import '../../../domain/money.dart';
import 'expense_category.dart';

/// Champ d'une Depense susceptible d'être invalide, identifié de manière
/// stable et indépendante de la locale.
enum ExpenseField {
  /// Montant en unités mineures (R1.7, R1.8).
  amount,

  /// Devise (R1.2).
  currency,

  /// Catégorie (R1.9).
  category,

  /// Description (R1.1).
  description,
}

/// Erreur de validation portant sur un [ExpenseField] précis, accompagnée d'un
/// message destiné à l'utilisateur **en français** (R1.7, R1.8, R1.9, R4.5).
class ExpenseFieldError {
  /// Construit une erreur de champ.
  const ExpenseFieldError(this.field, this.message);

  /// Champ concerné par l'erreur.
  final ExpenseField field;

  /// Message en français à afficher au Commercant.
  final String message;

  @override
  bool operator ==(Object other) =>
      other is ExpenseFieldError && other.field == field && other.message == message;

  @override
  int get hashCode => Object.hash(field, message);

  @override
  String toString() => 'ExpenseFieldError($field, "$message")';
}

/// Résultat **immuable** d'une validation de Depense.
///
/// Soit valide ([isValid] == true, [errors] vide), soit invalide avec un ou
/// plusieurs [ExpenseFieldError] (champ + message FR). Aucune persistance ne
/// doit avoir lieu tant que [isValid] est faux ; les valeurs saisies sont
/// conservées par l'appelant (R1.7, R1.8, R1.9, R1.10, R4.5).
class ExpenseValidation {
  /// Construit un résultat de validation à partir de la liste d'erreurs.
  const ExpenseValidation(this.errors);

  /// Résultat valide (aucune erreur).
  const ExpenseValidation.valid() : errors = const [];

  /// Liste ordonnée des erreurs de champ (vide ⇒ valide).
  final List<ExpenseFieldError> errors;

  /// `true` lorsqu'aucune erreur n'est présente.
  bool get isValid => errors.isEmpty;

  /// Retourne la première erreur concernant [field], ou `null` si ce champ est
  /// valide.
  ExpenseFieldError? errorFor(ExpenseField field) {
    for (final error in errors) {
      if (error.field == field) {
        return error;
      }
    }
    return null;
  }
}

/// ExpenseValidator — validation **pure, déterministe et sans I/O** d'une
/// Depense avant persistance (Requirements 1.2, 1.7, 1.8, 1.9, 4.5).
///
/// N'effectue aucune écriture ni accès réseau : il prend les champs saisis et
/// retourne un [ExpenseValidation]. Les règles appliquées :
///
/// - `amountMinor` : entier compris entre [minAmountMinor] et [maxAmountMinor]
///   inclus. Absent, ≤ 0 ⇒ message « montant entier strictement positif »
///   (R1.7) ; au-delà du maximum ⇒ message indiquant le plafond (R1.8).
/// - `currency` : appartient à [allowedCurrencies] = { USD, CDF } (R1.2).
/// - `category` : présent et appartenant à `ExpenseCategory.values` (R1.9). En
///   Dart l'enum garantit l'appartenance ; `null` ⇒ catégorie « à compléter »
///   refusée avec la liste des catégories autorisées.
/// - `description` : au plus [maxDescriptionLength] caractères (R1.1).
class ExpenseValidator {
  /// Constructeur const : le validateur est sans état.
  const ExpenseValidator();

  /// Borne inférieure inclusive du montant (unités mineures) — R1.2.
  static const int minAmountMinor = 1;

  /// Borne supérieure inclusive du montant (unités mineures) — R1.2, R1.8.
  static const int maxAmountMinor = 999999999999;

  /// Longueur maximale de la description (R1.1).
  static const int maxDescriptionLength = 280;

  /// Devises autorisées pour une Depense (R1.2).
  static const Set<Currency> allowedCurrencies = {Currency.usd, Currency.cdf};

  /// Valide les champs d'une Depense et retourne le résultat agrégé.
  ///
  /// Toutes les règles sont évaluées (les erreurs ne sont pas court-circuitées)
  /// afin que l'utilisateur voie l'ensemble des champs à corriger en une fois.
  ExpenseValidation validate({
    required int? amountMinor,
    required Currency? currency,
    required ExpenseCategory? category,
    required String description,
  }) {
    final errors = <ExpenseFieldError>[];

    // Montant : entier strictement positif, dans les bornes (R1.7, R1.8).
    if (amountMinor == null || amountMinor <= 0) {
      errors.add(
        const ExpenseFieldError(
          ExpenseField.amount,
          'Le montant doit être un nombre entier strictement positif.',
        ),
      );
    } else if (amountMinor > maxAmountMinor) {
      errors.add(
        const ExpenseFieldError(
          ExpenseField.amount,
          'Le montant ne peut pas dépasser $maxAmountMinor (en unités mineures).',
        ),
      );
    }

    // Devise : USD ou CDF uniquement (R1.2).
    if (currency == null || !allowedCurrencies.contains(currency)) {
      errors.add(
        const ExpenseFieldError(
          ExpenseField.currency,
          'La devise doit être USD ou CDF.',
        ),
      );
    }

    // Catégorie : présente et dans l'ensemble fermé (R1.9).
    if (category == null) {
      errors.add(
        const ExpenseFieldError(
          ExpenseField.category,
          "La catégorie est obligatoire et doit être l'une de : "
          'transport, loyer, électricité, salaires, achat marchandise, divers.',
        ),
      );
    }

    // Description : au plus 280 caractères (R1.1). On compte les points de code
    // Unicode (runes) pour rester déterministe et indépendant de l'encodage UTF-16.
    if (description.runes.length > maxDescriptionLength) {
      errors.add(
        const ExpenseFieldError(
          ExpenseField.description,
          'La description ne peut pas dépasser $maxDescriptionLength caractères.',
        ),
      );
    }

    return ExpenseValidation(List.unmodifiable(errors));
  }
}
