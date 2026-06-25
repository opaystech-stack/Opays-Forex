import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Valeur de remplacement affichée à la place d'un secret dans toute
/// représentation textuelle (cohérente avec `SecretRedactor.placeholder`).
const String _kTokenMask = '***';

/// Objet-valeur immuable encapsulant un token d'authentification.
///
/// Garantie de sécurité (Requirement 9.3) : la valeur brute n'est **jamais**
/// exposée par [toString], ce qui empêche toute fuite accidentelle via un
/// `print`, un log, une interpolation de chaîne ou un message d'erreur. La
/// valeur réelle n'est accessible que volontairement via [value].
///
/// L'égalité est définie sur la valeur sous-jacente afin de rester utilisable
/// dans des tests et des comparaisons, sans pour autant divulguer le secret.
class AuthToken {
  /// Construit un token à partir de sa [value] brute.
  const AuthToken(this.value);

  /// Valeur brute du token. À n'utiliser que pour l'envoyer au serveur (en-tête
  /// `Authorization`) ; ne jamais journaliser ni afficher cette valeur.
  final String value;

  /// Vrai si le token est vide (aucune session).
  bool get isEmpty => value.isEmpty;

  /// Vrai si le token porte une valeur non vide.
  bool get isNotEmpty => value.isNotEmpty;

  /// Représentation **masquée** : ne révèle jamais la valeur du token (R9.3).
  @override
  String toString() => 'Token($_kTokenMask)';

  @override
  bool operator ==(Object other) => other is AuthToken && other.value == value;

  @override
  int get hashCode => value.hashCode;
}

/// Point d'accès **exclusif** aux tokens d'authentification sur l'appareil.
///
/// Conforme au steering sécurité OpaysBiz et aux exigences 9.1/9.2/9.3 :
/// - tous les tokens (accès + rafraîchissement) sont conservés dans le
///   Stockage_Securise (`flutter_secure_storage`, chiffré par la plateforme) ;
/// - toute lecture/écriture/suppression de token passe par cette API : aucun
///   autre composant ne doit instancier `FlutterSecureStorage` pour des tokens ;
/// - aucune valeur de token n'est journalisée ni incluse dans une représentation
///   de chaîne : [toString] est masqué et les lectures renvoient un [AuthToken]
///   dont le `toString` est lui aussi masqué.
///
/// Ce store **n'effectue aucun appel réseau** : il ne fait qu'interfacer le
/// stockage sécurisé local (offline-first).
///
/// Les opérations d'écriture/lecture sont *best-effort* : si le stockage
/// sécurisé est indisponible (ex. WebCrypto absent en contexte HTTP non
/// sécurisé), l'erreur est absorbée silencieusement plutôt que de faire échouer
/// le flux — cohérent avec le comportement de `ApiClient`.
class SecureTokenStore {
  /// Construit le store. Une instance [FlutterSecureStorage] peut être injectée
  /// (tests), sinon l'implémentation par défaut de la plateforme est utilisée.
  SecureTokenStore({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  /// Clé de stockage du jeton d'accès (alignée sur `ApiClient`).
  static const String accessTokenKey = 'access_token';

  /// Clé de stockage du jeton de rafraîchissement.
  static const String refreshTokenKey = 'refresh_token';

  final FlutterSecureStorage _storage;

  /// Enregistre le jeton d'accès dans le Stockage_Securise (R9.1).
  Future<void> writeAccessToken(String token) => _write(accessTokenKey, token);

  /// Lit le jeton d'accès. Renvoie `null` si aucune session n'est disponible
  /// (ou si le stockage sécurisé est indisponible).
  Future<AuthToken?> readAccessToken() => _read(accessTokenKey);

  /// Supprime le jeton d'accès du Stockage_Securise.
  Future<void> deleteAccessToken() => _delete(accessTokenKey);

  /// Enregistre le jeton de rafraîchissement dans le Stockage_Securise (R9.1).
  Future<void> writeRefreshToken(String token) =>
      _write(refreshTokenKey, token);

  /// Lit le jeton de rafraîchissement. Renvoie `null` si absent/indisponible.
  Future<AuthToken?> readRefreshToken() => _read(refreshTokenKey);

  /// Supprime le jeton de rafraîchissement du Stockage_Securise.
  Future<void> deleteRefreshToken() => _delete(refreshTokenKey);

  /// Efface tous les tokens (déconnexion). Tolérant : un stockage indisponible
  /// n'est pas une erreur (rien à nettoyer).
  Future<void> clear() async {
    await _delete(accessTokenKey);
    await _delete(refreshTokenKey);
  }

  /// Écriture *best-effort* : un échec de persistance n'interrompt pas le flux.
  Future<void> _write(String key, String value) async {
    try {
      await _storage.write(key: key, value: value);
    } catch (_) {
      // Stockage sécurisé indisponible : on ignore silencieusement.
    }
  }

  /// Lecture tolérante : renvoie `null` en cas d'absence ou d'indisponibilité.
  Future<AuthToken?> _read(String key) async {
    try {
      final value = await _storage.read(key: key);
      if (value == null || value.isEmpty) return null;
      return AuthToken(value);
    } catch (_) {
      return null;
    }
  }

  /// Suppression tolérante.
  Future<void> _delete(String key) async {
    try {
      await _storage.delete(key: key);
    } catch (_) {
      // Rien à supprimer si le stockage est indisponible.
    }
  }

  /// Représentation **masquée** : ne révèle jamais le contenu du store (R9.3).
  @override
  String toString() => 'SecureTokenStore($_kTokenMask)';
}

/// Provider Riverpod du point d'accès unique aux tokens (R9.2).
///
/// Toute la couche présentation/réseau doit lire/écrire les tokens via ce
/// provider, jamais en instanciant directement `FlutterSecureStorage`.
final secureTokenStoreProvider = Provider<SecureTokenStore>(
  (ref) => SecureTokenStore(),
);
