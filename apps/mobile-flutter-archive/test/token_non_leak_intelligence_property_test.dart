import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/network/secret_redactor.dart';
import 'package:opaysbiz/core/security/secure_token_store.dart';

/// Test de propriété — Feature: intelligent-stock-rag-ocr, Property 22.
///
/// **Property 22 : Non-fuite des tokens d'authentification.**
/// Pour tout token d'authentification, sa valeur n'apparaît jamais dans la
/// représentation textuelle du [SecureTokenStore], ni dans les journaux, ni
/// dans un message affiché à l'écran.
///
/// **Validates: Requirements 16.2, 16.3**
///
/// ## Positionnement par rapport à l'existant
/// La spec `mobile-voice-first-ui` (Property 13) couvre déjà le masquage de
/// `toString()` sur [AuthToken] et [SecureTokenStore]. Ce test **étend** la
/// garantie aux deux autres surfaces de fuite citées par R16.3 — les
/// **journaux** et les **messages affichés** — en faisant passer le token par
/// la couche de redaction réellement utilisée avant toute journalisation ou
/// affichage ([SecretRedactor]). Il n'y a donc pas de duplication triviale :
/// on vérifie l'invariant de bout en bout sur les trois surfaces.
///
/// Cibles sous test : [SecureTokenStore] / [AuthToken] (`core/security`) et
/// [SecretRedactor] (`core/network`). Aucune source n'est modifiée : le store
/// masque déjà ses tokens. Bibliothèque PBT : `glados` (≥ 100 itérations).
///
/// ## Stratégie de génération (générateur intelligent)
/// On génère des tokens **opaques, non dégénérés et distinctifs** : un préfixe
/// (`tk-`/`rt-`) jamais présent dans une représentation masquée (`Token(***)`,
/// `SecureTokenStore(***)`), dans le remplaçant (`***`) ni dans les libellés de
/// redaction (`Authorization`, `accessToken`, ...). Sans ce marqueur, une
/// valeur de token pourrait coïncider fortuitement avec une partie non
/// sensible de la sortie (ex. un token « T » serait un sous-mot de
/// `Token(***)`), rendant la propriété ininterprétable. La queue couvre des
/// caractères réalistes **et** spéciaux. Des cas limites explicites (JWT-like,
/// très long, caractères spéciaux, vide) sont vérifiés à chaque itération.

/// Stockage sécurisé **en mémoire** (fake) injecté dans [SecureTokenStore] :
/// aucun accès plateforme/réseau. `noSuchMethod` intercepte read/write/delete
/// sans réimplémenter toute la surface de `FlutterSecureStorage`.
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

/// Alphabet réaliste d'un token opaque (façon base64-url + séparateurs JWT).
const String _tokenAlphabet =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.~+/';

/// Caractères spéciaux susceptibles d'apparaître dans un payload mal formé ou
/// hostile : espaces, guillemets, accolades, séparateurs, métacaractères.
const String _specialChars = ' "\'{}[]:=,;\\&%\$#@!?';

extension _TokenAny on Any {
  /// Génère un token arbitraire mais distinctif : un [marker] non dégénéré
  /// suivi d'une queue aléatoire non vide (alphanumérique + caractères
  /// spéciaux). Le marqueur garantit l'interprétabilité (cf. en-tête).
  Generator<String> tokenWith(String marker) => nonEmptyList(
        choose('$_tokenAlphabet$_specialChars'.split('')),
      ).map((chars) => '$marker${chars.join()}');

  /// Jeton d'accès arbitraire.
  Generator<String> get accessToken => tokenWith('tk-');

  /// Jeton de rafraîchissement arbitraire.
  Generator<String> get refreshToken => tokenWith('rt-');
}

/// Construit toutes les surfaces textuelles où un token pourrait fuiter, après
/// passage par les mécanismes de masquage/redaction réels, puis renvoie chaque
/// surface étiquetée pour des messages d'erreur explicites.
Future<List<MapEntry<String, String>>> _leakSurfaces(String token) async {
  final store = SecureTokenStore(storage: _InMemorySecureStorage());
  await store.writeAccessToken(token);
  await store.writeRefreshToken(token);

  // Journaux structurés : en-têtes et corps assainis avant journalisation.
  final headersLog = jsonEncode(
    SecretRedactor.redactHeaders(<String, dynamic>{
      'Authorization': 'Bearer $token',
      'X-Auth-Token': token,
      'Content-Type': 'application/json',
    }),
  );
  final bodyLog = jsonEncode(
    SecretRedactor.redactBody(<String, dynamic>{
      'accessToken': token,
      'refreshToken': token,
      'nested': <String, dynamic>{'token': token},
      'note': 'requête IA',
    }),
  );

  // Message libre de journal/diagnostic assaini.
  final freeText = SecretRedactor.redactString(
    'POST /rag/ask Authorization: Bearer $token ; accessToken=$token',
  );

  // Message affiché à l'écran : l'app n'expose qu'un AuthToken (masqué), jamais
  // la valeur brute.
  final displayedMessage = 'Session active — ${AuthToken(token)}';

  return <MapEntry<String, String>>[
    MapEntry('SecureTokenStore.toString()', store.toString()),
    MapEntry('AuthToken (interpolation)', '${AuthToken(token)}'),
    MapEntry('message affiché', displayedMessage),
    MapEntry('journal en-têtes', headersLog),
    MapEntry('journal corps', bodyLog),
    MapEntry('journal texte libre', freeText),
  ];
}

void main() {
  // Feature: intelligent-stock-rag-ocr, Property 22
  //
  // Property 22 — Non-fuite des tokens d'authentification.
  // Pour tout token, sa valeur n'apparaît jamais dans la représentation
  // textuelle du SecureTokenStore, ni dans les journaux (en-têtes, corps,
  // texte libre assainis), ni dans un message affiché à l'écran. Les
  // représentations masquées exposées restent constantes.
  //
  // Validates: Requirements 16.2, 16.3
  Glados2<String, String>(
    any.accessToken,
    any.refreshToken,
    ExploreConfig(numRuns: 200),
  ).test(
    'Feature: intelligent-stock-rag-ocr, Property 22',
    (String access, String refresh) async {
      // Cas limites explicites, vérifiés à chaque itération, tous distinctifs
      // (préfixe non dégénéré) pour rester interprétables.
      final candidates = <String>[
        access,
        refresh,
        'tk-${'a' * 4096}', // très long
        'tk-aaaaaaaa.bbbbbbbb.cccccccc', // façon JWT (trois segments)
        'tk- valeur "avec" {espaces}=et:caractères/spéciaux', // spéciaux
      ];

      for (final token in candidates) {
        // Le token généré est par construction non vide.
        expect(token.isNotEmpty, isTrue);

        // (R16.2) La représentation textuelle masquée est invariante.
        final surfaces = await _leakSurfaces(token);
        expect(
          surfaces[0].value,
          'SecureTokenStore(***)',
          reason: 'SecureTokenStore.toString() doit être masqué.',
        );
        expect(
          AuthToken(token).toString(),
          'Token(***)',
          reason: 'AuthToken.toString() doit être masqué.',
        );

        // (R16.2 + R16.3) Aucune surface ne contient la valeur brute du token.
        for (final surface in surfaces) {
          expect(
            surface.value.contains(token),
            isFalse,
            reason: 'Fuite du token dans ${surface.key} : ${surface.value}',
          );
        }
      }

      // Cas limite : token vide (aucune session). Le masquage reste constant et
      // il n'y a aucune valeur exploitable à divulguer. (On n'applique pas le
      // test de non-inclusion : la chaîne vide est sous-chaîne de tout texte.)
      final emptyStore = SecureTokenStore(storage: _InMemorySecureStorage());
      await emptyStore.writeAccessToken('');
      await emptyStore.writeRefreshToken('');
      expect(emptyStore.toString(), 'SecureTokenStore(***)');
      expect(const AuthToken('').toString(), 'Token(***)');
      // Une valeur vide stockée n'expose aucune session.
      expect(await emptyStore.readAccessToken(), isNull);
      expect(await emptyStore.readRefreshToken(), isNull);
    },
  );
}
