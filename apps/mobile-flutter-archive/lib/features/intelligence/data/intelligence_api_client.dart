import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/redacting_log_interceptor.dart';
import '../../../core/security/secure_token_store.dart';
import 'secure_token_auth_interceptor.dart';

/// Client HTTP dédié aux **fonctions intelligentes** (RAG, OCR, requêtes IA)
/// joignant automatiquement le token d'authentification du Tenant à chaque
/// appel Backend (R16.4) sans jamais le journaliser ni l'afficher (R16.3).
///
/// Conception (réutilisation, pas réinvention) :
/// - transport `Dio` (même pile que `core/network/ApiClient`) ;
/// - injection du token via [SecureTokenAuthInterceptor], qui lit le
///   [SecureTokenStore] — point d'accès **exclusif** aux tokens (R16.1) ;
/// - journalisation via `RedactingLogInterceptor` (`SecretRedactor`), ajouté
///   **après** l'intercepteur d'autorisation afin que l'en-tête `Authorization`
///   soit déjà présent puis expurgé avant toute émission de log (R16.3).
///
/// Ce client n'est volontairement **pas** le `ApiClient` du cœur métier : la
/// couche intelligence a sa propre frontière réseau (R7) et sa propre source de
/// token (`SecureTokenStore`), ce qui évite tout couplage et toute duplication
/// de la logique de session du cœur offline-first.
class IntelligenceApiClient {
  /// Construit le client autour d'une [baseUrl] Backend et d'un
  /// [SecureTokenStore] (injectable pour les tests). Un puits de log optionnel
  /// ([logSink]) permet d'observer les journaux expurgés en test.
  IntelligenceApiClient({
    required String baseUrl,
    required SecureTokenStore tokenStore,
    void Function(String message)? logSink,
  }) : dio = Dio(
          BaseOptions(
            baseUrl: baseUrl,
            connectTimeout: const Duration(seconds: 15),
            receiveTimeout: const Duration(seconds: 30),
            headers: {'Accept-Encoding': 'gzip'},
          ),
        ) {
    // 1) Injection du token (en premier) : l'en-tête Authorization est posé.
    dio.interceptors.add(SecureTokenAuthInterceptor(tokenStore));
    // 2) Journalisation expurgée (ensuite) : tout log produit est déjà
    //    débarrassé de l'en-tête Authorization et des autres secrets (R16.3).
    dio.interceptors.add(RedactingLogInterceptor(sink: logSink));
  }

  /// Instance Dio configurée pour les appels intelligents.
  final Dio dio;
}

/// Provider Riverpod du client intelligent. La `baseUrl` est attendue d'une
/// configuration d'environnement ; on la surcharge typiquement à l'amorçage de
/// l'app. Le token est toujours lu via le `secureTokenStoreProvider` partagé.
final intelligenceApiClientProvider = Provider<IntelligenceApiClient>(
  (ref) => IntelligenceApiClient(
    baseUrl: const String.fromEnvironment(
      'OPAYSBIZ_API_BASE_URL',
      defaultValue: 'http://localhost:3000',
    ),
    tokenStore: ref.watch(secureTokenStoreProvider),
  ),
);
