import 'phone_validator.dart';

/// Champs du formulaire d'inscription d'un nouveau Commercant.
///
/// Sert de clé stable pour signaler à la couche `presentation` quel champ
/// est en erreur, sans que celle-ci ne porte la moindre logique de validation.
enum RegistrationField { businessName, name, phone, password }

/// Résultat de la validation côté client du formulaire d'inscription.
///
/// Immuable. Expose une carte ordonnée `champ -> message français` ; un
/// résultat sans erreur est considéré comme valide.
class RegistrationValidationResult {
  const RegistrationValidationResult(this.errors);

  /// Erreurs par champ ; vide si le formulaire est valide.
  final Map<RegistrationField, String> errors;

  /// `true` si et seulement si aucun champ n'est en erreur.
  bool get isValid => errors.isEmpty;

  /// Message d'erreur français associé à [field], ou `null` si valide.
  String? errorFor(RegistrationField field) => errors[field];
}

/// Validation des champs d'inscription côté client (couche `domain` pure).
///
/// Conforme au Requirement 1.5 : si un champ obligatoire est absent ou
/// invalide, l'App_Mobile rejette la soumission et signale précisément le
/// champ à corriger en français, **avant toute transmission au Backend**
/// (`POST /auth/register`).
///
/// Les contraintes reflètent celles du Backend (`RegisterDto`) :
/// - `businessName` : requis, ≤ 200 caractères ;
/// - `name` : requis, ≤ 200 caractères ;
/// - `phone` : format international à indicatif pays (réutilise [PhoneValidator]) ;
/// - `password` : 8 à 100 caractères.
///
/// Fonction totale : toute combinaison d'entrées (y compris `null`) produit un
/// [RegistrationValidationResult], jamais d'exception.
class RegistrationValidator {
  const RegistrationValidator._();

  /// Longueur maximale partagée par le nom d'entreprise et le nom.
  static const int _maxNameLength = 200;

  /// Longueur minimale du mot de passe (miroir du Backend).
  static const int _minPasswordLength = 8;

  /// Longueur maximale du mot de passe (miroir du Backend).
  static const int _maxPasswordLength = 100;

  /// Valide les champs d'inscription et retourne le détail des erreurs.
  ///
  /// La carte d'erreurs préserve l'ordre des champs du formulaire afin que la
  /// couche `presentation` puisse mettre en avant le premier champ fautif.
  static RegistrationValidationResult validate({
    String? businessName,
    String? name,
    String? phone,
    String? password,
  }) {
    final errors = <RegistrationField, String>{};

    final trimmedBusiness = businessName?.trim() ?? '';
    if (trimmedBusiness.isEmpty) {
      errors[RegistrationField.businessName] =
          "Le nom de l'entreprise est obligatoire.";
    } else if (trimmedBusiness.length > _maxNameLength) {
      errors[RegistrationField.businessName] =
          "Le nom de l'entreprise ne doit pas dépasser $_maxNameLength caractères.";
    }

    final trimmedName = name?.trim() ?? '';
    if (trimmedName.isEmpty) {
      errors[RegistrationField.name] = 'Le nom est obligatoire.';
    } else if (trimmedName.length > _maxNameLength) {
      errors[RegistrationField.name] =
          'Le nom ne doit pas dépasser $_maxNameLength caractères.';
    }

    final trimmedPhone = phone?.trim() ?? '';
    if (trimmedPhone.isEmpty) {
      errors[RegistrationField.phone] =
          'Le numéro de téléphone est obligatoire.';
    } else if (!PhoneValidator.isValid(trimmedPhone)) {
      errors[RegistrationField.phone] =
          'Le numéro de téléphone doit être au format international (ex. +243...).';
    }

    // Le mot de passe n'est jamais rogné ni journalisé : seules ses bornes de
    // longueur sont contrôlées.
    final pwd = password ?? '';
    if (pwd.isEmpty) {
      errors[RegistrationField.password] = 'Le mot de passe est obligatoire.';
    } else if (pwd.length < _minPasswordLength) {
      errors[RegistrationField.password] =
          'Le mot de passe doit comporter au moins $_minPasswordLength caractères.';
    } else if (pwd.length > _maxPasswordLength) {
      errors[RegistrationField.password] =
          'Le mot de passe ne doit pas dépasser $_maxPasswordLength caractères.';
    }

    return RegistrationValidationResult(Map.unmodifiable(errors));
  }
}
