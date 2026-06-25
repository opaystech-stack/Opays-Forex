import 'package:dio/dio.dart';

/// Libellés d'erreur réseau en **français**, centralisés et volontairement
/// génériques : ils ne révèlent jamais de détail technique sensible (corps de
/// réponse Backend, en-têtes, token, trace). Conforme à R18.4/R18.5 et au
/// steering sécurité (aucune divulgation).
class ApiErrorMessages {
  const ApiErrorMessages._();

  /// Rejet d'autorisation (HTTP 403) : l'utilisateur authentifié n'a pas le
  /// Role requis pour l'action demandée.
  static const String forbidden = 'Action non autorisée pour le rôle courant.';

  /// Réseau indisponible / serveur injoignable (offline, timeout).
  static const String network =
      'Impossible de joindre le serveur. Vérifiez votre connexion réseau.';

  /// Erreur côté serveur (5xx) ou réponse inattendue.
  static const String server = 'Erreur du serveur. Veuillez réessayer.';

  /// Repli générique pour toute autre erreur.
  static const String unknown =
      'Une erreur est survenue. Veuillez réessayer.';
}

/// Exception métier signalant qu'une requête Backend a été rejetée pour
/// **défaut d'autorisation** (HTTP 403).
///
/// Elle porte un [message] en français prêt à afficher. Elle n'est volontairement
/// **pas** un écran bloquant global : la couche présentation choisit de l'afficher
/// de façon non destructive (snackbar / encart), conformément au pilier
/// offline-first (R18.4).
class AuthorizationException implements Exception {
  const AuthorizationException([this.message = ApiErrorMessages.forbidden]);

  /// Message destiné à l'affichage utilisateur, en français.
  final String message;

  @override
  String toString() => 'AuthorizationException($message)';
}

/// Vrai si [error] correspond à un rejet d'autorisation Backend (HTTP 403),
/// qu'il s'agisse d'une [AuthorizationException] déjà mappée ou d'une
/// [DioException] brute de type `badResponse` avec un statut 403.
bool isAuthorizationError(Object? error) {
  if (error is AuthorizationException) {
    return true;
  }
  if (error is DioException) {
    if (error.error is AuthorizationException) {
      return true;
    }
    return error.response?.statusCode == 403;
  }
  return false;
}

/// Mapper partagé : traduit n'importe quelle erreur réseau en message
/// utilisateur **français**, sans jamais exposer de détail sensible.
///
/// Fonction totale : toute entrée produit un message non vide. Le cas 403 est
/// traité en priorité (R18.4).
String mapApiErrorToFrenchMessage(Object? error) {
  if (isAuthorizationError(error)) {
    return ApiErrorMessages.forbidden;
  }
  if (error is AuthorizationException) {
    return error.message;
  }
  if (error is DioException) {
    return _mapDioException(error);
  }
  return ApiErrorMessages.unknown;
}

String _mapDioException(DioException e) {
  switch (e.type) {
    case DioExceptionType.connectionTimeout:
    case DioExceptionType.sendTimeout:
    case DioExceptionType.receiveTimeout:
    case DioExceptionType.connectionError:
      return ApiErrorMessages.network;
    case DioExceptionType.badResponse:
      final status = e.response?.statusCode ?? 0;
      if (status == 403) {
        return ApiErrorMessages.forbidden;
      }
      if (status >= 500) {
        return ApiErrorMessages.server;
      }
      return ApiErrorMessages.server;
    case DioExceptionType.badCertificate:
    case DioExceptionType.cancel:
    case DioExceptionType.unknown:
      return ApiErrorMessages.network;
  }
}
