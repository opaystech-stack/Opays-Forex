import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/security/secure_token_store.dart';

/// Test de propriété — Feature: mobile-voice-first-ui, Property 13.
///
/// **Property 13 : Non-fuite des tokens d'authentification.**
/// Pour tout token d'authentification, la valeur du token n'apparaît jamais
/// dans la sérialisation de l'état applicatif, dans les messages affichés, ni
/// dans la journalisation. Concrètement, pour tout type porteur de token
/// ([AuthToken], [SecureTokenStore]), la valeur brute ne doit JAMAIS apparaître
/// dans `toString()` ni dans une interpolation de chaîne (`'$token'`).
///
/// **Validates: Requirements 9.3**
///
/// Cible sous test : [AuthToken] et [SecureTokenStore] (couche
/// `core/security`). Bibliothèque PBT : `glados` (≥ 100 itérations via
/// `ExploreConfig`).
///
/// ## Stratégie de génération (générateur intelligent)
/// On génère des tokens **opaques** et **non dégénérés** : un préfixe
/// distinctif (`tk-`/`rt-`) jamais présent dans la représentation masquée
/// (`Token(***)`, `SecureTokenStore(***)`) suivi d'une queue alphanumérique
/// façon base64-url. Le préfixe garantit qu'une valeur de token ne peut pas
/// coïncider fortuitement avec une partie non sensible de la sortie textuelle,
/// ce qui rendrait la propriété ininterprétable.

/// Stockage sécurisé **en mémoire** (fake) injecté dans [SecureTokenStore] :
/// aucun accès plateforme/réseau. `noSuchMethod` intercepte read/write/delete
/// sans avoir à réimplémenter toute la surface de `FlutterSecureStorage`.
class _InMemorySecureStorage implements FlutterSecureStorage {
  final Map<String, String> _data = <String, String>{};

  @override
  dynamic noSuchMethod(Invocation invocation) {
    final name = invocation.memberName;
    if (name == #write) {
      final key = invocation.namedArguments[#key] as String;
      final value = invocation.namedArguments[#value] as String?;
      if (value == null) {
        _data.remove(key);
      } else {
        _data[key] = value;
      }
      return Future<void>.value();
    }
    if (name == #read) {
      final key = invocation.namedArguments[#key] as String;
      return Future<String?>.value(_data[key]);
    }
    if (name == #delete) {
      final key = invocation.namedArguments[#key] as String;
      _data.remove(key);
      return Future<void>.value();
    }
    return Future<void>.value();
  }
}

/// Alphabet réaliste d'un token opaque (façon base64-url).
const String _tokenAlphabet =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

extension _TokenAny on Any {
  /// Génère un token arbitraire mais non dégénéré : un [marker] distinctif
  /// suivi d'une queue alphanumérique aléatoire non vide.
  Generator<String> tokenWith(String marker) => nonEmptyList(
        choose(_tokenAlphabet.split('')),
      ).map((chars) => '$marker${chars.join()}');

  /// Jeton d'accès arbitraire.
  Generator<String> get accessToken => tokenWith('tk-');

  /// Jeton de rafraîchissement arbitraire.
  Generator<String> get refreshToken => tokenWith('rt-');
}

void main() {
  // Feature: mobile-voice-first-ui, Property 13
  //
  // Property 13 — Non-fuite des tokens d'authentification.
  // Pour tout couple (jeton d'accès, jeton de rafraîchissement) généré, aucune
  // valeur de token n'apparaît dans `toString()` du type porteur ni dans une
  // interpolation de chaîne, et le store écrit/lit les tokens sans jamais les
  // exposer dans sa propre représentation textuelle.
  //
  // Validates: Requirements 9.3
  Glados2<String, String>(
    any.accessToken,
    any.refreshToken,
    ExploreConfig(numRuns: 200),
  ).test(
    'Feature: mobile-voice-first-ui, Property 13',
    (String access, String refresh) async {
      // ---- (1) AuthToken : toString() masqué, ne révèle jamais la valeur.
      for (final value in <String>[access, refresh]) {
        final token = AuthToken(value);

        expect(
          token.toString(),
          'Token(***)',
          reason: 'AuthToken.toString() doit être masqué.',
        );
        expect(
          token.toString().contains(value),
          isFalse,
          reason: 'AuthToken.toString() fuit la valeur : $token',
        );

        // Interpolation de chaîne : '$token' passe par toString() => masqué.
        final interpolated = '$token';
        expect(
          interpolated.contains(value),
          isFalse,
          reason: "L'interpolation '\$token' fuit la valeur : $interpolated",
        );
      }

      // ---- (2) SecureTokenStore : après écriture des tokens, sa
      // représentation textuelle ne contient aucune valeur de token.
      final store = SecureTokenStore(storage: _InMemorySecureStorage());
      await store.writeAccessToken(access);
      await store.writeRefreshToken(refresh);

      final storeText = store.toString();
      expect(
        storeText,
        'SecureTokenStore(***)',
        reason: 'SecureTokenStore.toString() doit être masqué.',
      );
      expect(
        storeText.contains(access),
        isFalse,
        reason: 'SecureTokenStore.toString() fuit le jeton accès : $storeText',
      );
      expect(
        storeText.contains(refresh),
        isFalse,
        reason: 'SecureTokenStore.toString() fuit le jeton refresh : $storeText',
      );

      // ---- (3) Les tokens relus restent eux-mêmes masqués (AuthToken).
      final readAccess = await store.readAccessToken();
      final readRefresh = await store.readRefreshToken();

      expect(readAccess, isNotNull);
      expect(readRefresh, isNotNull);
      expect(readAccess!.value, access, reason: 'Round-trip de la valeur.');
      expect(readRefresh!.value, refresh, reason: 'Round-trip de la valeur.');

      for (final entry in <MapEntry<AuthToken, String>>[
        MapEntry(readAccess, access),
        MapEntry(readRefresh, refresh),
      ]) {
        final rendered = '${entry.key}';
        expect(
          rendered.contains(entry.value),
          isFalse,
          reason: 'AuthToken relu fuit la valeur : $rendered',
        );
      }
    },
  );
}
