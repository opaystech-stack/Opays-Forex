import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/network/api_client.dart';
import 'package:opaysbiz/core/network/secret_redactor.dart';

/// Adaptateur HTTP factice : renvoie un corps de réponse paramétrable (porteur
/// de secrets) sans réseau réel, afin d'observer ce que la couche de log
/// expurgée émet à l'aller (requête) comme au retour (réponse).
class _StubAdapter implements HttpClientAdapter {
  _StubAdapter(this.responseJson);

  final String responseJson;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    return ResponseBody.fromString(
      responseJson,
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// Alphabet réaliste d'un secret (jeton/mot de passe) façon base64-url.
const String _secretAlphabet =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

extension _SecretAny on Any {
  /// Génère un secret arbitraire mais non dégénéré : un préfixe distinctif
  /// (jamais présent dans l'échafaudage du log : méthodes HTTP, chemins, clés
  /// JSON, placeholder) suivi d'une queue alphanumérique aléatoire. Le préfixe
  /// garantit que le secret ne peut pas coïncider fortuitement avec une partie
  /// non sensible du journal, ce qui rendrait la propriété ininterprétable.
  Generator<String> secret(String marker) => nonEmptyList(
        choose(_secretAlphabet.split('')),
      ).map((chars) => '$marker${chars.join()}');

  /// Un mot de passe arbitraire.
  Generator<String> get password => secret('pw-');

  /// Un jeton (access/refresh) arbitraire.
  Generator<String> get token => secret('tk-');
}

void main() {
  // Feature: mobile-merchant-suite, Property 4
  //
  // Property 4 — Aucun secret journalisé ni affiché.
  // Pour toute opération d'authentification et tout couple (mot de passe,
  // token) généré, ni le mot de passe ni les tokens n'apparaissent dans les
  // journaux (couche de log expurgée) ni dans aucune sortie textuelle produite
  // par la couche de redaction, qu'ils soient placés dans les en-têtes, le
  // corps de la requête ou le corps de la réponse.
  //
  // Validates: Requirements 2.5, 18.5
  Glados2<String, String>(
    any.password,
    any.token,
    // ignore: avoid_redundant_argument_values
    ExploreConfig(numRuns: 200),
  ).test(
    'Feature: mobile-merchant-suite, Property 4',
    (password, token) async {
      // --- En-têtes porteurs de secrets (Authorization + clés sensibles).
      final headers = <String, dynamic>{
        'Authorization': 'Bearer $token',
        'X-Api-Key': token,
        'Content-Type': 'application/json',
      };

      // --- Corps de requête d'authentification, secrets imbriqués + listes.
      final requestBody = <String, dynamic>{
        'phone': '+243990000000',
        'password': password,
        'motdepasse': password,
        'session': <String, dynamic>{
          'refreshToken': token,
          'accessToken': token,
        },
        'items': <dynamic>[
          <String, dynamic>{'idToken': token},
        ],
      };

      // --- Corps de réponse renvoyé par le Backend, secrets imbriqués.
      final responseBody = <String, dynamic>{
        'accessToken': token,
        'refreshToken': token,
        'user': <String, dynamic>{'name': 'Jean'},
      };

      // ---- (1) Couche de redaction pure : aucune sortie ne contient le secret.
      final redactedHeaders = jsonEncode(SecretRedactor.redactHeaders(headers));
      final redactedReqBody = jsonEncode(SecretRedactor.redactBody(requestBody));
      final redactedRespBody =
          jsonEncode(SecretRedactor.redactBody(responseBody));
      final redactedFreeText = SecretRedactor.redactString(
        'connexion phone=+243990000000 Authorization: Bearer $token '
        'password=$password',
      );

      for (final output in <String>[
        redactedHeaders,
        redactedReqBody,
        redactedRespBody,
        redactedFreeText,
      ]) {
        expect(
          output.contains(password),
          isFalse,
          reason: 'Mot de passe exposé dans la sortie expurgée : $output',
        );
        expect(
          output.contains(token),
          isFalse,
          reason: 'Token exposé dans la sortie expurgée : $output',
        );
      }

      // ---- (2) Couche de log réelle (intercepteur Dio) : capture des journaux
      // émis à l'aller comme au retour, aucun ne doit contenir de secret.
      final logs = <String>[];
      final client = ApiClient(
        baseUrl: 'http://localhost:3000',
        logSink: logs.add,
      );
      client.dio.httpClientAdapter = _StubAdapter(jsonEncode(responseBody));

      await client.dio.request<dynamic>(
        '/auth/login',
        data: requestBody,
        options: Options(method: 'POST', headers: headers),
      );

      expect(logs, isNotEmpty, reason: 'La couche de log doit émettre.');
      for (final line in logs) {
        expect(
          line.contains(password),
          isFalse,
          reason: 'Mot de passe journalisé : $line',
        );
        expect(
          line.contains(token),
          isFalse,
          reason: 'Token journalisé : $line',
        );
      }
    },
  );
}
