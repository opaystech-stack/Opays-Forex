import 'package:flutter/foundation.dart' show immutable;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/domain/phone_validator.dart';
import '../data/onboarding_express_repository.dart';
import '../domain/onboarding_express.dart';

/// État immuable de l'Onboarding_Express (R13).
///
/// ## Garantie de sécurité (R13.5, Property 22)
/// Cet état ne contient **jamais** de token d'authentification : les tokens sont
/// persistés exclusivement dans le `SecureTokenStore` par la couche `data`. Ainsi
/// aucune sérialisation, aucun message et aucun log de cet état ne peut divulguer
/// un token.
@immutable
class OnboardingExpressState {
  const OnboardingExpressState({
    required this.step,
    this.phone = '',
    this.storeName = '',
    this.commerceType,
    this.submitting = false,
    this.errorMessage,
  });

  /// État initial : première étape (téléphone), aucun champ saisi (R13.1).
  const OnboardingExpressState.initial()
      : step = OnboardingExpressStep.phone,
        phone = '',
        storeName = '',
        commerceType = null,
        submitting = false,
        errorMessage = null;

  /// Étape courante du parcours ordonné (R13.1).
  final OnboardingExpressStep step;

  /// Numéro de téléphone normalisé (E.164) saisi à l'étape 1. **Conservé** lors
  /// d'un échec OTP afin de ne jamais le réinitialiser (R13.4).
  final String phone;

  /// Nom de la première Boutique saisi à l'étape 3.
  final String storeName;

  /// Type de commerce canonique choisi à l'étape 4, ou `null` tant qu'absent.
  final String? commerceType;

  /// Vrai pendant une opération réseau (envoi/vérification OTP, création compte).
  final bool submitting;

  /// Message d'erreur **français** à afficher, ou `null` si aucun (R13.4).
  final String? errorMessage;

  /// Vrai si le parcours est terminé : Tenant + première Boutique créés (R13.3).
  bool get isCompleted => step == OnboardingExpressStep.completed;

  OnboardingExpressState copyWith({
    OnboardingExpressStep? step,
    String? phone,
    String? storeName,
    String? commerceType,
    bool? submitting,
    String? errorMessage,
    bool clearError = false,
    bool clearCommerceType = false,
  }) {
    return OnboardingExpressState(
      step: step ?? this.step,
      phone: phone ?? this.phone,
      storeName: storeName ?? this.storeName,
      commerceType:
          clearCommerceType ? null : (commerceType ?? this.commerceType),
      submitting: submitting ?? this.submitting,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    );
  }
}

/// OnboardingExpressController — séquence le parcours d'inscription minimal en
/// quatre étapes ordonnées (R13).
///
/// ## Responsabilités
/// - **Séquence ordonnée** `téléphone → OTP → nom boutique → type de commerce`
///   (R13.1) : chaque transition n'a lieu que depuis l'étape attendue, ce qui
///   garantit l'ordre quel que soit l'enchaînement des appels (Property 17).
/// - **Exclusion logo/document** (R13.2) : aucune étape obligatoire de logo ni de
///   Document_Entreprise ; ces enrichissements relèvent de l'Espace_Base_
///   Connaissances optionnel (R14).
/// - **Résilience OTP** (R13.4) : un échec de vérification affiche un message
///   **français**, **conserve** le numéro déjà saisi et reste à l'étape OTP pour
///   autoriser une nouvelle tentative — sans jamais réinitialiser le numéro.
/// - **Complétion** (R13.3) : à la validation du type de commerce, crée le Tenant
///   et la première Boutique via le repository, puis passe à
///   [OnboardingExpressStep.completed] (l'ouverture du Tableau_Bord_Adaptatif est
///   déclenchée par la couche présentation en observant cet état).
/// - **Tokens** (R13.5) : la persistance des tokens est entièrement déléguée au
///   repository (SecureTokenStore) ; le contrôleur n'en détient jamais la valeur.
class OnboardingExpressController extends StateNotifier<OnboardingExpressState> {
  OnboardingExpressController(this._repository)
      : super(const OnboardingExpressState.initial());

  final OnboardingExpressRepository _repository;

  /// Étape 1 — valide le numéro [phone] (format international), demande l'envoi
  /// du code OTP, puis avance à l'étape OTP en **conservant** le numéro normalisé.
  ///
  /// Sans effet hors de l'étape téléphone (préserve l'ordre, R13.1). Un format
  /// invalide ou un échec d'envoi affiche un message FR et reste à l'étape 1.
  Future<void> submitPhone(String phone) async {
    if (state.step != OnboardingExpressStep.phone || state.submitting) return;

    final normalized = PhoneValidator.normalize(phone);
    if (normalized == null) {
      state = state.copyWith(errorMessage: OnboardingExpressMessages.invalidPhone);
      return;
    }

    state = state.copyWith(
      phone: normalized,
      submitting: true,
      clearError: true,
    );
    try {
      await _repository.requestOtp(normalized);
      state = state.copyWith(
        step: OnboardingExpressStep.otp,
        submitting: false,
        clearError: true,
      );
    } on OtpRequestException catch (e) {
      // Numéro conservé ; on reste à l'étape téléphone pour réessayer.
      state = state.copyWith(submitting: false, errorMessage: e.message);
    } catch (_) {
      state = state.copyWith(
        submitting: false,
        errorMessage: OnboardingExpressMessages.otpSendFailed,
      );
    }
  }

  /// Demande un renvoi du code OTP depuis l'étape OTP, sans réinitialiser le
  /// numéro déjà saisi (R13.4). Sans effet hors de l'étape OTP.
  Future<void> resendOtp() async {
    if (state.step != OnboardingExpressStep.otp || state.submitting) return;
    state = state.copyWith(submitting: true, clearError: true);
    try {
      await _repository.requestOtp(state.phone);
      state = state.copyWith(submitting: false, clearError: true);
    } on OtpRequestException catch (e) {
      state = state.copyWith(submitting: false, errorMessage: e.message);
    } catch (_) {
      state = state.copyWith(
        submitting: false,
        errorMessage: OnboardingExpressMessages.otpSendFailed,
      );
    }
  }

  /// Étape 2 — vérifie le [code] OTP pour le numéro conservé.
  ///
  /// **Résilience (R13.4)** : un format invalide ou un code refusé affiche un
  /// message **français**, **conserve** le numéro de téléphone déjà saisi et
  /// **reste** à l'étape OTP pour permettre une nouvelle tentative. En cas de
  /// succès, les tokens sont persistés par le repository (SecureTokenStore,
  /// R13.5) et le parcours avance à l'étape « nom de boutique ».
  ///
  /// Sans effet hors de l'étape OTP (préserve l'ordre, R13.1).
  Future<void> submitOtp(String code) async {
    if (state.step != OnboardingExpressStep.otp || state.submitting) return;

    final normalized = OnboardingExpressValidator.normalizeOtp(code);
    if (normalized == null) {
      state = state.copyWith(
        errorMessage: OnboardingExpressMessages.invalidOtpFormat,
      );
      return;
    }

    state = state.copyWith(submitting: true, clearError: true);
    try {
      final outcome = await _repository.verifyOtp(
        phone: state.phone,
        code: normalized,
      );
      if (outcome == OtpVerificationOutcome.verified) {
        state = state.copyWith(
          step: OnboardingExpressStep.storeName,
          submitting: false,
          clearError: true,
        );
      } else {
        // Échec : numéro conservé, on reste à l'étape OTP (R13.4).
        state = state.copyWith(
          submitting: false,
          errorMessage: OnboardingExpressMessages.otpVerificationFailed,
        );
      }
    } catch (_) {
      // Erreur inattendue : message FR, numéro conservé, nouvelle tentative.
      state = state.copyWith(
        submitting: false,
        errorMessage: OnboardingExpressMessages.otpVerificationFailed,
      );
    }
  }

  /// Étape 3 — enregistre le nom de la première Boutique et avance à l'étape
  /// « type de commerce ». Un nom vide/trop long affiche un message FR et reste
  /// à l'étape 3. Sans effet hors de l'étape « nom de boutique » (R13.1).
  void submitStoreName(String name) {
    if (state.step != OnboardingExpressStep.storeName || state.submitting) {
      return;
    }
    final normalized = OnboardingExpressValidator.normalizeStoreName(name);
    if (normalized == null) {
      state = state.copyWith(
        errorMessage: OnboardingExpressMessages.invalidStoreName,
      );
      return;
    }
    state = state.copyWith(
      storeName: normalized,
      step: OnboardingExpressStep.commerceType,
      clearError: true,
    );
  }

  /// Étape 4 — sélectionne le type de commerce (sans valider tout de suite),
  /// permettant à l'UI de mettre en évidence le choix courant.
  void selectCommerceType(String value) {
    if (state.step != OnboardingExpressStep.commerceType) return;
    if (!OnboardingExpressValidator.isValidCommerceType(value)) return;
    state = state.copyWith(commerceType: value.trim(), clearError: true);
  }

  /// Étape 4 — valide le type de commerce et **complète** le parcours : crée le
  /// Tenant + la première Boutique via le repository (R13.3), puis passe à
  /// [OnboardingExpressStep.completed].
  ///
  /// [commerceType] est optionnel : s'il est fourni, il remplace la sélection
  /// courante. Un type absent/invalide affiche un message FR et reste à l'étape
  /// 4. Un échec de création affiche un message FR sans réinitialiser les champs
  /// déjà saisis (nouvelle tentative possible). Sans effet hors de l'étape
  /// « type de commerce » (R13.1).
  Future<void> completeOnboarding([String? commerceType]) async {
    if (state.step != OnboardingExpressStep.commerceType || state.submitting) {
      return;
    }

    final chosen = commerceType ?? state.commerceType;
    if (!OnboardingExpressValidator.isValidCommerceType(chosen)) {
      state = state.copyWith(
        errorMessage: OnboardingExpressMessages.invalidCommerceType,
      );
      return;
    }
    final canonical = chosen!.trim();

    state = state.copyWith(
      commerceType: canonical,
      submitting: true,
      clearError: true,
    );
    try {
      await _repository.provisionTenantAndStore(
        phone: state.phone,
        storeName: state.storeName,
        commerceType: canonical,
      );
      state = state.copyWith(
        step: OnboardingExpressStep.completed,
        submitting: false,
        clearError: true,
      );
    } on OnboardingProvisioningException catch (e) {
      state = state.copyWith(submitting: false, errorMessage: e.message);
    } catch (_) {
      state = state.copyWith(
        submitting: false,
        errorMessage: OnboardingExpressMessages.provisioningFailed,
      );
    }
  }

  /// Réinitialise le parcours à son état initial (ex. abandon explicite).
  void reset() => state = const OnboardingExpressState.initial();
}

/// Provider du contrôleur d'Onboarding_Express (couche `application`, Riverpod).
final onboardingExpressControllerProvider = StateNotifierProvider.autoDispose<
    OnboardingExpressController, OnboardingExpressState>(
  (ref) => OnboardingExpressController(
    ref.watch(onboardingExpressRepositoryProvider),
  ),
);
