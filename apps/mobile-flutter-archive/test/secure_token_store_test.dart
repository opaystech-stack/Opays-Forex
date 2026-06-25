import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/security/secure_token_store.dart';

/// Faux [FlutterSecureStorage] en mémoire, injecté dans [SecureTokenStore]
/// pour vérifier — sans plateforme réelle — que **tout** accès aux tokens
/// transite par l'API du store (R9.1/9.2).
///
/// Le fake journalise les clés effectivement lues/écrites/supprimées afin de
/// prouver que le store route les opérations vers `access_token` /
/// `refresh_token` et nul autre canal. `throwOnAccess` simule un stockage
/// sécurisé indisponible pour vérifier le comportement *best-effort*.
class _FakeSecureStorage implements FlutterSecureStorage {
  final Map<String, String> data = {};
  final List<String> reads = [];
  final List<String> writes = [];
  final List<String> deletes = [];
  bool throwOnAccess = false;

  @override
  Future<void> write({
    required String key,
    required String? value,
    IOSOptions? iOptions,
    AndroidOptions? aOptions,
    LinuxOptions? lOptions,
    WebOptions? webOptions,
    MacOsOptions? mOptions,
    WindowsOptions? wOptions,
  }) async {
    if (throwOnAccess) throw Exception('stockage sécurisé indisponible');
    writes.add(key);
    if (value == null) {
      data.remove(key);
    } else {
      data[key] = value;
    }
  }

  @override
  Future<String?> read({
    required String key,
    IOSOptions? iOptions,
    AndroidOptions? aOptions,
    LinuxOptions? lOptions,
    WebOptions? webOptions,
    MacOsOptions? mOptions,
    WindowsOptions? wOptions,
  }) async {
    if (throwOnAccess) throw Exception('stockage sécurisé indisponible');
    reads.add(key);
    return data[key];
  }

  @override
  Future<void> delete({
    required String key,
    IOSOptions? iOptions,
    AndroidOptions? aOptions,
    LinuxOptions? lOptions,
    WebOptions? webOptions,
    MacOsOptions? mOptions,
    WindowsOptions? wOptions,
  }) async {
    if (throwOnAccess) throw Exception('stockage sécurisé indisponible');
    deletes.add(key);
    data.remove(key);
  }

  // Les autres membres de l'API (listeners, readAll, containsKey, options...)
  // ne sont pas utilisés par SecureTokenStore : on les délègue à noSuchMethod.
  @override
  dynamic noSuchMethod(Invocation invocation) =>
      super.noSuchMethod(invocation);
}

void main() {
  late _FakeSecureStorage storage;
  late SecureTokenStore store;

  setUp(() {
    storage = _FakeSecureStorage();
    store = SecureTokenStore(storage: storage);
  });

  group("Jeton d'accès (R9.1/9.2)", () {
    test('writeAccessToken/readAccessToken : aller-retour renvoie un AuthToken',
        () async {
      await store.writeAccessToken('tok-acces-123');

      final token = await store.readAccessToken();

      expect(token, isNotNull);
      expect(token!.value, 'tok-acces-123');
      // Égalité par valeur sans divulgation.
      expect(token, const AuthToken('tok-acces-123'));
    });

    test("readAccessToken renvoie null en l'absence de jeton", () async {
      expect(await store.readAccessToken(), isNull);
    });

    test('readAccessToken renvoie null pour une valeur vide stockée', () async {
      // Une chaîne vide en stockage = aucune session exploitable.
      storage.data[SecureTokenStore.accessTokenKey] = '';

      expect(await store.readAccessToken(), isNull);
    });

    test('deleteAccessToken supprime le jeton', () async {
      await store.writeAccessToken('tok-acces');
      expect(await store.readAccessToken(), isNotNull);

      await store.deleteAccessToken();

      expect(await store.readAccessToken(), isNull);
    });
  });

  group('Jeton de rafraîchissement (R9.1/9.2)', () {
    test('write/read : aller-retour renvoie un AuthToken', () async {
      await store.writeRefreshToken('refresh-456');

      final token = await store.readRefreshToken();

      expect(token, isNotNull);
      expect(token!.value, 'refresh-456');
    });

    test("readRefreshToken renvoie null en l'absence de jeton", () async {
      expect(await store.readRefreshToken(), isNull);
    });

    test('deleteRefreshToken supprime le jeton', () async {
      await store.writeRefreshToken('refresh-456');
      await store.deleteRefreshToken();

      expect(await store.readRefreshToken(), isNull);
    });
  });

  group('clear() — déconnexion', () {
    test("efface l'accès ET le rafraîchissement", () async {
      await store.writeAccessToken('a');
      await store.writeRefreshToken('r');

      await store.clear();

      expect(await store.readAccessToken(), isNull);
      expect(await store.readRefreshToken(), isNull);
    });
  });

  group('API unique : routage vers les clés attendues (R9.1/9.2)', () {
    test('les clés de stockage sont access_token / refresh_token', () {
      expect(SecureTokenStore.accessTokenKey, 'access_token');
      expect(SecureTokenStore.refreshTokenKey, 'refresh_token');
    });

    test('writeAccessToken écrit sur la clé access_token', () async {
      await store.writeAccessToken('x');

      expect(storage.writes, ['access_token']);
      expect(storage.data.keys, contains('access_token'));
    });

    test('readAccessToken lit la clé access_token', () async {
      await store.readAccessToken();

      expect(storage.reads, ['access_token']);
    });

    test('writeRefreshToken écrit sur la clé refresh_token', () async {
      await store.writeRefreshToken('x');

      expect(storage.writes, ['refresh_token']);
    });

    test('readRefreshToken lit la clé refresh_token', () async {
      await store.readRefreshToken();

      expect(storage.reads, ['refresh_token']);
    });

    test('clear supprime exactement les deux clés de tokens', () async {
      await store.clear();

      expect(storage.deletes, ['access_token', 'refresh_token']);
    });

    test("aucune clé hors access_token/refresh_token n'est touchée",
        () async {
      await store.writeAccessToken('a');
      await store.writeRefreshToken('r');
      await store.readAccessToken();
      await store.readRefreshToken();
      await store.deleteAccessToken();
      await store.deleteRefreshToken();

      const allowed = {'access_token', 'refresh_token'};
      expect(storage.writes.toSet().difference(allowed), isEmpty);
      expect(storage.reads.toSet().difference(allowed), isEmpty);
      expect(storage.deletes.toSet().difference(allowed), isEmpty);
    });
  });

  group('Tolérance best-effort : stockage indisponible', () {
    test("une écriture en échec n'interrompt pas le flux", () async {
      storage.throwOnAccess = true;

      // Ne doit pas lever : l'erreur de persistance est absorbée.
      await expectLater(store.writeAccessToken('a'), completes);
    });

    test('une lecture en échec renvoie null', () async {
      storage.throwOnAccess = true;

      expect(await store.readAccessToken(), isNull);
      expect(await store.readRefreshToken(), isNull);
    });

    test('clear tolère un stockage indisponible', () async {
      storage.throwOnAccess = true;

      await expectLater(store.clear(), completes);
    });
  });
}
