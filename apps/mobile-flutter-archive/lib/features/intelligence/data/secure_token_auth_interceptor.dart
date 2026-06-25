import 'package:dio/dio.dart';

import '../../../core/security/secure_token_store.dart';

/// Intercepteur Dio joignant le **token d'authentification** du Tenant à
/// l'en-tête `Authorization` de **chaque** appel intelligent vers le Backend
/// (R16.4).
///
/// Source de vérité du token : le [SecureTokenStore] (`core/security`) — point
/// d'accès **exclusif** aux tokens sur l'appareil. Cet intercepteur ne lit
/// jamais `flutter_secure_storage` directement et ne met jamais le token en
/// cache : il délègue toute lecture au store (qui masque ses valeurs et reste
/// tolérant à un stockage indisponible).
///
/// Sécurité (R16.1, R16.3) :
/// - la valeur brute du token n'est utilisée que pour construire l'en-tête
///   `Authorization: Bearer <token>` ; elle n'est jamais journalisée ni
///   affichée par cet intercepteur ;
/// - la journalisation du trafic est assurée séparément par
///   `RedactingLogInterceptor` (via `SecretRedactor`), ajouté **après** cet
///   intercepteur afin que l'en-tête `Authorization` soit déjà présent puis
///   systématiquement expurgé avant toute émission de log.
///
/// Comportement « échec ouvert non bloquant » : si aucune session n'est
/// disponible (token absent/vide), l'en-tête n'est pas ajouté et la requête
/// poursuit son cours — le Backend appliquera son propre contrôle d'accès.
class SecureTokenAuthInterceptor extends Interceptor {
  /// Construit l'intercepteur autour du [SecureTokenStore] fourni (injectable
  /// pour les tests).
  SecureTokenAuthInterceptor(this._tokenStore);

  /// Nom de l'en-tête HTTP standard porteur du jeton (RFC 7235).
  static const String authorizationHeader = 'Authorization';

  /// Schéma d'autorisation (jeton porteur, RFC 6750).
  static const String bearerScheme = 'Bearer';

  final SecureTokenStore _tokenStore;

  @override
  Future<void> onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    final token = await _tokenStore.readAccessToken();
    if (token != null && token.isNotEmpty) {
      // La valeur brute n'est utilisée que pour l'en-tête ; jamais journalisée
      // ici (la redaction est appliquée par RedactingLogInterceptor).
      options.headers[authorizationHeader] = '$bearerScheme ${token.value}';
    }
    handler.next(options);
  }
}
