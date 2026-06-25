import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/providers.dart';
import '../../../core/security/secure_token_store.dart';

/// Issue d'une tentative de vérification OTP.
///
/// Le résultat ne transporte **jamais** la valeur des tokens vers la couche
/// application/présentation : les tokens issus de l'Onboarding_Express sont
/// persistés directement dans le [SecureTokenStore] par le repository (R13.5),
/// point d'accès exclusif aux tokens. Ce résultat n'indique que le succès ou
/// l'échec de la vérification (Property 22 : non-divulgation des tokens).
enum OtpVerificationOutcome {
  /// OTP valide : les tokens ont été persistés dans le SecureTokenStore (R13.5).
  verified,

  /// OTP refusé par le Backend : nouvelle tentative possible (R13.4).
  rejected,
}

/// Exception non destructive : l'envoi du code OTP a échoué (réseau / service).
///
/// Porte un [message] **français** prêt à afficher (R13.4). N'expose aucun
/// détail technique sensible.
class OtpRequestException implements Exception {
  const OtpRequestException(this.message);
  final String message;
  @override
  String toString() => 'OtpRequestException($message)';
}

/// Exception non destructive : la création du Tenant + première Boutique a
/// échoué à la complétion de l'Onboarding_Express (R13.3).
class OnboardingProvisioningException implements Exception {
  const OnboardingProvisioningException(this.message);
  final String message;
  @override
  String toString() => 'OnboardingProvisioningException($message)';
}

/// Abstraction de la couche `data` de l'Onboarding_Express.
///
/// Découple le contrôleur (`application`) du transport réseau, ce qui permet de
/// tester la séquence et la résilience du parcours (Property 17) sans réseau.
///
/// ## Sécurité (R13.5, Property 22)
/// L'implémentation **doit** persister tout token d'authentification obtenu dans
/// le [SecureTokenStore] et ne **jamais** retourner sa valeur à l'appelant.
abstract class OnboardingExpressRepository {
  /// Demande l'envoi d'un code OTP au [phone] (format international déjà validé).
  ///
  /// Lève [OtpRequestException] (message FR) si l'envoi échoue.
  Future<void> requestOtp(String phone);

  /// Vérifie le [code] OTP pour le [phone]. En cas de succès, persiste les
  /// tokens dans le [SecureTokenStore] (R13.5) et retourne
  /// [OtpVerificationOutcome.verified]. Un code refusé retourne
  /// [OtpVerificationOutcome.rejected] (nouvelle tentative possible, R13.4).
  Future<OtpVerificationOutcome> verifyOtp({
    required String phone,
    required String code,
  });

  /// Crée le Tenant et la première Boutique à la complétion du parcours (R13.3).
  ///
  /// Lève [OnboardingProvisioningException] (message FR) en cas d'échec.
  Future<void> provisionTenantAndStore({
    required String phone,
    required String storeName,
    required String commerceType,
  });
}

/// Implémentation REST de [OnboardingExpressRepository].
///
/// S'appuie sur l'[ApiClient] partagé (Dio + injection JWT + journalisation
/// expurgée) et persiste les tokens **exclusivement** via le [SecureTokenStore]
/// (R13.5). La valeur brute des tokens n'est jamais journalisée ni retournée.
class ApiOnboardingExpressRepository implements OnboardingExpressRepository {
  ApiOnboardingExpressRepository(this._api, this._tokenStore);

  final ApiClient _api;
  final SecureTokenStore _tokenStore;

  @override
  Future<void> requestOtp(String phone) async {
    try {
      await _api.dio.post<Map<String, dynamic>>(
        '/auth/otp/request',
        data: {'phone': phone},
      );
    } on DioException {
      throw const OtpRequestException(
        "Impossible d'envoyer le code de vérification. Veuillez réessayer.",
      );
    }
  }

  @override
  Future<OtpVerificationOutcome> verifyOtp({
    required String phone,
    required String code,
  }) async {
    try {
      final res = await _api.dio.post<Map<String, dynamic>>(
        '/auth/otp/verify',
        data: {'phone': phone, 'code': code},
      );
      await _persistTokens(res.data);
      return OtpVerificationOutcome.verified;
    } on DioException catch (e) {
      // Un code incorrect/expiré est signalé par le Backend en 400/401 : on le
      // requalifie en « rejeté » pour permettre une nouvelle tentative (R13.4),
      // sans propager d'erreur bloquante ni de détail sensible.
      final status = e.response?.statusCode ?? 0;
      if (status == 400 || status == 401) {
        return OtpVerificationOutcome.rejected;
      }
      rethrow;
    }
  }

  @override
  Future<void> provisionTenantAndStore({
    required String phone,
    required String storeName,
    required String commerceType,
  }) async {
    try {
      final res = await _api.dio.post<Map<String, dynamic>>(
        '/auth/onboarding/complete',
        data: {
          'phone': phone,
          'storeName': storeName,
          'commerceType': commerceType,
        },
      );
      // La complétion peut renvoyer des tokens de session définitifs : on les
      // persiste de façon sécurisée s'ils sont présents (R13.5).
      await _persistTokens(res.data);
    } on DioException {
      throw const OnboardingProvisioningException(
        'La création de votre compte a échoué. Veuillez réessayer.',
      );
    }
  }

  /// Persiste les tokens présents dans [body] dans le [SecureTokenStore]
  /// uniquement (R13.5). Aucune valeur n'est journalisée ni retournée.
  Future<void> _persistTokens(Map<String, dynamic>? body) async {
    if (body == null) return;
    final accessToken = (body['accessToken'] as String?) ?? '';
    final refreshToken = (body['refreshToken'] as String?) ?? '';
    if (accessToken.isNotEmpty) {
      await _tokenStore.writeAccessToken(accessToken);
      // Maintient le cache mémoire de l'ApiClient cohérent pour la session
      // courante (sans journaliser la valeur).
      await _api.saveAccessToken(accessToken);
    }
    if (refreshToken.isNotEmpty) {
      await _tokenStore.writeRefreshToken(refreshToken);
    }
  }
}

/// Provider du repository d'Onboarding_Express (substituable en test).
final onboardingExpressRepositoryProvider =
    Provider<OnboardingExpressRepository>(
  (ref) => ApiOnboardingExpressRepository(
    ref.watch(apiClientProvider),
    ref.watch(secureTokenStoreProvider),
  ),
);
