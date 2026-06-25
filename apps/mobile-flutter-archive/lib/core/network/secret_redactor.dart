/// Expurgation (redaction) des secrets avant toute journalisation ou affichage.
///
/// Conforme au steering sécurité OpaysBiz et aux exigences R2.5 / R18.5 :
/// **aucun mot de passe ni token** ne doit apparaître dans les journaux ou dans
/// un texte destiné à l'utilisateur (OWASP A02 — Cryptographic Failures,
/// A09 — Security Logging Failures).
///
/// Toutes les fonctions sont **pures et totales** : elles ne modifient jamais la
/// structure d'origine (copie défensive) et renvoient toujours une valeur du
/// même type, où les valeurs sensibles sont remplacées par [placeholder].
class SecretRedactor {
  const SecretRedactor._();

  /// Valeur de remplacement affichée à la place d'un secret.
  static const String placeholder = '***';

  /// Noms d'en-têtes HTTP porteurs d'un secret (comparaison insensible à la
  /// casse). Couvre l'en-tête `Authorization` (`Bearer <token>`) et les cookies.
  ///
  /// Les valeurs sont stockées sous forme **normalisée** ([_normalize] :
  /// minuscules, sans séparateurs `-`/`_`/espace) afin que la comparaison via
  /// `_normalize(key)` réussisse — sinon `x-api-key` (→ `xapikey`) ne matcherait
  /// jamais et le token fuiterait dans les journaux (R2.5 / R18.5).
  static const Set<String> sensitiveHeaders = {
    'authorization',
    'cookie',
    'setcookie',
    'xauthtoken',
    'xapikey',
    'proxyauthorization',
  };

  /// Clés de corps de requête/réponse porteuses d'un secret (comparaison
  /// insensible à la casse, et tolérante au `snake_case` / `camelCase`).
  /// Couvre le mot de passe (R2.5) et les jetons d'authentification (R18.5).
  static const Set<String> sensitiveKeys = {
    'password',
    'motdepasse',
    'pwd',
    'token',
    'accesstoken',
    'refreshtoken',
    'idtoken',
    'secret',
    'apikey',
    'authorization',
    'otp',
    'code',
  };

  /// Normalise une clé pour la comparaison : minuscules sans séparateurs
  /// (`access_token`, `access-token`, `accessToken` → `accesstoken`).
  static String _normalize(String key) =>
      key.toLowerCase().replaceAll(RegExp(r'[_\-\s]'), '');

  /// Vrai si [key] correspond à un en-tête sensible.
  static bool _isSensitiveHeader(String key) =>
      sensitiveHeaders.contains(_normalize(key)) ||
      sensitiveKeys.contains(_normalize(key));

  /// Vrai si [key] correspond à une clé de corps sensible.
  static bool _isSensitiveKey(String key) =>
      sensitiveKeys.contains(_normalize(key));

  /// Renvoie une copie des [headers] où la valeur de chaque en-tête sensible
  /// (`Authorization`, cookies, …) est remplacée par [placeholder].
  static Map<String, dynamic> redactHeaders(Map<String, dynamic>? headers) {
    if (headers == null) {
      return <String, dynamic>{};
    }
    return headers.map((key, value) {
      if (_isSensitiveHeader(key)) {
        return MapEntry(key, placeholder);
      }
      return MapEntry(key, _redactValue(value, parentKeySensitive: false));
    });
  }

  /// Renvoie une copie de [body] (Map, List, ou scalaire) où toute valeur
  /// associée à une clé sensible (`password`, `token`, …) est remplacée par
  /// [placeholder]. Le parcours est récursif (structures imbriquées).
  static Object? redactBody(Object? body) =>
      _redactValue(body, parentKeySensitive: false);

  static Object? _redactValue(
    Object? value, {
    required bool parentKeySensitive,
  }) {
    if (parentKeySensitive) {
      // La clé parente est sensible : on masque toute la valeur, quelle que
      // soit sa forme (chaîne, nombre, objet imbriqué).
      return placeholder;
    }
    if (value is Map) {
      final redacted = <String, dynamic>{};
      value.forEach((key, dynamic v) {
        final keyStr = key.toString();
        redacted[keyStr] = _redactValue(
          v,
          parentKeySensitive: _isSensitiveKey(keyStr),
        );
      });
      return redacted;
    }
    if (value is List) {
      return value
          .map<dynamic>(
            (dynamic e) => _redactValue(e, parentKeySensitive: false),
          )
          .toList();
    }
    if (value is String) {
      return redactString(value);
    }
    return value;
  }

  /// Expurge les motifs de secret présents dans une chaîne libre :
  /// - jetons `Bearer <token>` et jetons JWT (`xxx.yyy.zzz`) ;
  /// - affectations `label=valeur` ou `label: valeur` dont le label est sensible
  ///   (`password`, `motdepasse`, `token`, `accessToken`, `x-api-key`, …),
  ///   tolérant aux séparateurs `-`/`_` dans le label.
  ///
  /// Utilisable pour assainir un message libre avant journalisation/affichage
  /// (R2.5 / R18.5). Fonction pure et totale.
  static String redactString(String input) {
    var out = input.replaceAll(
      RegExp(r'Bearer\s+[A-Za-z0-9\-._~+/]+=*', caseSensitive: false),
      'Bearer $placeholder',
    );
    // Jetons de type JWT (trois segments base64url séparés par des points).
    out = out.replaceAll(
      RegExp(r'[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}'),
      placeholder,
    );
    // Affectations `label[:=] valeur` pour tout label sensible : on masque la
    // valeur, quelle que soit sa forme (évite la fuite d'un secret passé en
    // `password=...` ou `X-Api-Key: ...` dans un texte concaténé).
    out = out.replaceAllMapped(_sensitiveAssignment, (m) {
      return '${m.group(1)}${m.group(2)}$placeholder';
    });
    return out;
  }

  /// Motif d'affectation d'un secret dans une chaîne libre : `label` sensible
  /// suivi d'un séparateur (`:` ou `=`) puis d'une valeur non vide. La valeur
  /// (groupe 3) est remplacée par [placeholder] ; le label + séparateur (groupes
  /// 1 et 2) sont conservés pour la lisibilité du journal.
  static final RegExp _sensitiveAssignment = RegExp(
    r'(authorization|x[-_]?api[-_]?key|x[-_]?auth[-_]?token|proxy[-_]?authorization|password|motdepasse|pwd|access[-_]?token|refresh[-_]?token|id[-_]?token|token|secret|api[-_]?key|otp)'
    r'(\s*[:=]\s*)'
    r'("?[^\s",}]+"?)',
    caseSensitive: false,
  );
}
