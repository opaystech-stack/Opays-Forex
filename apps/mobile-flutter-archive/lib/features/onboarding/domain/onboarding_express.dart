/// Domaine pur de l'Onboarding_Express (R13.1, R13.2, R13.4).
///
/// L'Onboarding_Express est le parcours d'inscription minimal en **quatre étapes
/// ordonnées** : `téléphone → OTP → nom de boutique → type de commerce` (R13.1).
/// Il **exclut** de son parcours obligatoire l'ajout de logo et de
/// Document_Entreprise (R13.2) — ces enrichissements relèvent de
/// l'Espace_Base_Connaissances optionnel (R14).
///
/// Cette couche est **pure** (aucune dépendance Flutter/réseau, fonctions
/// totales) afin d'être testable par propriétés (Property 17) et réutilisable.
library;

import 'onboarding_question.dart';

/// Étapes ordonnées de l'Onboarding_Express (R13.1).
///
/// L'ordre de déclaration **est** l'ordre du parcours ; il ne doit jamais être
/// réagencé. [completed] est l'état terminal une fois le Tenant et la première
/// Boutique créés (R13.3).
enum OnboardingExpressStep {
  /// Étape 1 : saisie du numéro de téléphone au format international (R13.1).
  phone,

  /// Étape 2 : vérification du code OTP reçu par SMS (R13.1, R13.4).
  otp,

  /// Étape 3 : saisie du nom de la première Boutique (R13.1).
  storeName,

  /// Étape 4 : choix du type de commerce (R13.1).
  commerceType,

  /// État terminal : Tenant + première Boutique créés, dashboard ouvert (R13.3).
  completed,
}

/// Séquence canonique des étapes **de saisie** (hors état terminal), dans
/// l'ordre imposé par R13.1.
const List<OnboardingExpressStep> kOnboardingExpressSequence =
    <OnboardingExpressStep>[
  OnboardingExpressStep.phone,
  OnboardingExpressStep.otp,
  OnboardingExpressStep.storeName,
  OnboardingExpressStep.commerceType,
];

/// Extension de navigation déterministe sur la séquence d'étapes.
extension OnboardingExpressStepX on OnboardingExpressStep {
  /// Étape suivante dans l'ordre du parcours (R13.1).
  ///
  /// Après [OnboardingExpressStep.commerceType], la progression mène à
  /// [OnboardingExpressStep.completed]. [OnboardingExpressStep.completed] est un
  /// état terminal : il se retourne lui-même.
  OnboardingExpressStep get next {
    switch (this) {
      case OnboardingExpressStep.phone:
        return OnboardingExpressStep.otp;
      case OnboardingExpressStep.otp:
        return OnboardingExpressStep.storeName;
      case OnboardingExpressStep.storeName:
        return OnboardingExpressStep.commerceType;
      case OnboardingExpressStep.commerceType:
        return OnboardingExpressStep.completed;
      case OnboardingExpressStep.completed:
        return OnboardingExpressStep.completed;
    }
  }

  /// Position (0-based) de l'étape dans la séquence de saisie, ou la longueur de
  /// la séquence pour l'état terminal. Utile pour un indicateur de progression.
  int get sequenceIndex {
    final index = kOnboardingExpressSequence.indexOf(this);
    return index < 0 ? kOnboardingExpressSequence.length : index;
  }
}

/// Options de **type de commerce** proposées à l'étape 4 (R13.1).
///
/// Réutilise sans duplication les choix du Questionnaire_Personnalisation
/// (`OnboardingField.businessType`) afin de rester aligné sur le
/// `ProfileConfigMapper` et d'éviter toute divergence de valeurs canoniques.
final List<OnboardingOption> kCommerceTypeOptions = List<OnboardingOption>.unmodifiable(
  kDefaultOnboardingQuestions
      .firstWhere((q) => q.field == OnboardingField.businessType)
      .options,
);

/// Validation pure des entrées de l'Onboarding_Express.
///
/// Fonctions **totales** : toute entrée (y compris `null`) produit un résultat,
/// jamais d'exception. Les messages d'erreur sont en français (steering).
class OnboardingExpressValidator {
  const OnboardingExpressValidator._();

  /// Longueur minimale d'un code OTP accepté (miroir des fournisseurs SMS).
  static const int otpMinDigits = 4;

  /// Longueur maximale d'un code OTP accepté.
  static const int otpMaxDigits = 8;

  /// Longueur maximale du nom de Boutique (aligné sur le Backend).
  static const int storeNameMaxLength = 200;

  /// Vrai si [code] est un code OTP plausible : uniquement des chiffres, longueur
  /// dans `[otpMinDigits, otpMaxDigits]`. Les séparateurs/espaces sont d'abord
  /// retirés.
  static bool isValidOtp(String? code) => normalizeOtp(code) != null;

  /// Normalise [code] en ne conservant que ses chiffres, ou retourne `null` si
  /// le résultat n'est pas un OTP plausible.
  static String? normalizeOtp(String? code) {
    if (code == null) return null;
    final digits = StringBuffer();
    for (var i = 0; i < code.length; i++) {
      final c = code[i];
      final unit = c.codeUnitAt(0);
      if (unit >= 0x30 && unit <= 0x39) {
        digits.write(c);
      } else if (c == ' ' || c == '-' || c == '.') {
        continue; // séparateurs de mise en forme tolérés
      } else {
        return null; // caractère non autorisé
      }
    }
    final value = digits.toString();
    if (value.length < otpMinDigits || value.length > otpMaxDigits) return null;
    return value;
  }

  /// Vrai si [name] est un nom de Boutique valide (non vide, ≤ 200 caractères).
  static bool isValidStoreName(String? name) => normalizeStoreName(name) != null;

  /// Normalise le nom de Boutique (trim), ou `null` s'il est invalide.
  static String? normalizeStoreName(String? name) {
    if (name == null) return null;
    final trimmed = name.trim();
    if (trimmed.isEmpty || trimmed.length > storeNameMaxLength) return null;
    return trimmed;
  }

  /// Vrai si [value] correspond à l'une des valeurs canoniques de type de
  /// commerce proposées à l'étape 4.
  static bool isValidCommerceType(String? value) {
    if (value == null) return false;
    final trimmed = value.trim();
    return kCommerceTypeOptions.any((o) => o.value == trimmed);
  }
}

/// Messages français de l'Onboarding_Express (R13.4, steering : messages en FR).
class OnboardingExpressMessages {
  const OnboardingExpressMessages._();

  /// Numéro de téléphone manquant ou de format invalide.
  static const String invalidPhone =
      'Le numéro de téléphone doit être au format international (ex. +243...).';

  /// Échec de l'envoi du code OTP (réseau ou service indisponible).
  static const String otpSendFailed =
      "Impossible d'envoyer le code de vérification. Veuillez réessayer.";

  /// Code OTP saisi au mauvais format.
  static const String invalidOtpFormat =
      'Le code de vérification doit comporter uniquement des chiffres.';

  /// Échec de vérification OTP — nouvelle tentative autorisée, numéro conservé
  /// (R13.4).
  static const String otpVerificationFailed =
      'Code de vérification incorrect. Veuillez réessayer.';

  /// Nom de Boutique manquant ou trop long.
  static const String invalidStoreName =
      'Le nom de la boutique est obligatoire (200 caractères maximum).';

  /// Type de commerce non sélectionné.
  static const String invalidCommerceType =
      'Veuillez choisir un type de commerce pour continuer.';

  /// Échec de création du Tenant + première Boutique à la complétion (R13.3).
  static const String provisioningFailed =
      'La création de votre compte a échoué. Veuillez réessayer.';
}
