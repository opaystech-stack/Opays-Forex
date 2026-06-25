import 'dart:convert';
import 'dart:developer' as developer;

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import 'secret_redactor.dart';

/// Intercepteur de journalisation Dio qui **expurge systématiquement les
/// secrets** (mot de passe, jetons, en-tête `Authorization`) avant toute
/// émission de log, à l'aller (requête), au retour (réponse) et en cas
/// d'erreur.
///
/// Conforme à R2.5 / R18.5 et au steering sécurité : aucun secret ne doit
/// figurer dans les journaux (OWASP A09 — Security Logging Failures).
///
/// - L'expurgation est appliquée via [SecretRedactor] (fonction pure).
/// - Par défaut, aucune émission en build *release* (les journaux de trafic ne
///   doivent pas exister en production) ; l'expurgation reste néanmoins
///   appliquée quelle que soit la cible.
/// - Le puits de log ([_sink]) est injectable pour les tests.
class RedactingLogInterceptor extends Interceptor {
  RedactingLogInterceptor({void Function(String message)? sink})
      : _sink = sink ?? _defaultSink;

  final void Function(String message) _sink;

  /// Puits par défaut : n'émet qu'en dehors des builds *release* afin de ne
  /// jamais produire de journaux de trafic en production.
  static void _defaultSink(String message) {
    if (!kReleaseMode) {
      developer.log(message, name: 'ApiClient');
    }
  }

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    _sink(
      '→ ${options.method} ${options.uri.path} '
      'headers=${_encode(SecretRedactor.redactHeaders(options.headers))} '
      'body=${_encode(SecretRedactor.redactBody(options.data))}',
    );
    handler.next(options);
  }

  @override
  void onResponse(
    Response<dynamic> response,
    ResponseInterceptorHandler handler,
  ) {
    _sink(
      '← ${response.statusCode} ${response.requestOptions.uri.path} '
      'body=${_encode(SecretRedactor.redactBody(response.data))}',
    );
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    // On ne journalise jamais `err.message` brut (peut contenir des fragments
    // de requête sensibles) : seulement statut, chemin et corps expurgé.
    _sink(
      '✗ ${err.response?.statusCode ?? '-'} ${err.requestOptions.uri.path} '
      'type=${err.type.name} '
      'body=${_encode(SecretRedactor.redactBody(err.response?.data))}',
    );
    handler.next(err);
  }

  /// Sérialise une valeur déjà expurgée pour le log, en restant tolérant aux
  /// types non sérialisables (repli sur `toString`, lui-même expurgé).
  static String _encode(Object? redacted) {
    if (redacted == null) {
      return 'null';
    }
    try {
      return jsonEncode(redacted);
    } catch (_) {
      return SecretRedactor.redactString(redacted.toString());
    }
  }
}
