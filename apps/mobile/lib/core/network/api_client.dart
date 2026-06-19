import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Client HTTP centralisé (Dio) avec injection automatique du JWT et compression.
///
/// Le jeton d'accès est conservé en **cache mémoire** ([_accessToken]) comme
/// source de vérité pour la session courante, et persisté *best-effort* dans le
/// stockage sécurisé. C'est indispensable sur le **web servi en contexte non
/// sécurisé** (HTTP + adresse IP, ex. `http://192.168.1.65:8080`) où
/// `flutter_secure_storage` s'appuie sur WebCrypto (`crypto.subtle`), API
/// uniquement disponible en HTTPS ou sur `localhost`. Dans ce cas, toute
/// lecture/écriture sécurisée est ignorée silencieusement plutôt que de faire
/// échouer la connexion. Sur mobile natif, la persistance reste pleinement
/// opérationnelle.
class ApiClient {
  ApiClient({required String baseUrl, FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage(),
        dio = Dio(
          BaseOptions(
            baseUrl: baseUrl,
            connectTimeout: const Duration(seconds: 15),
            receiveTimeout: const Duration(seconds: 30),
            headers: {'Accept-Encoding': 'gzip'},
          ),
        ) {
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = _accessToken ?? await _safeRead();
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          handler.next(options);
        },
      ),
    );
  }

  static const _accessTokenKey = 'access_token';

  final Dio dio;
  final FlutterSecureStorage _storage;

  /// Cache mémoire du jeton (source de vérité pour la session courante).
  String? _accessToken;

  Future<void> saveAccessToken(String token) async {
    _accessToken = token;
    await _safeWrite(token);
  }

  Future<void> clear() async {
    _accessToken = null;
    await _safeClear();
  }

  /// Lecture tolérante : renvoie `null` si le stockage sécurisé est indisponible
  /// (ex. WebCrypto absent en contexte HTTP non sécurisé).
  Future<String?> _safeRead() async {
    try {
      return await _storage.read(key: _accessTokenKey);
    } catch (_) {
      return null;
    }
  }

  /// Écriture *best-effort* : un échec de persistance ne doit jamais faire
  /// échouer la connexion (le jeton reste valable en mémoire pour la session).
  Future<void> _safeWrite(String token) async {
    try {
      await _storage.write(key: _accessTokenKey, value: token);
    } catch (_) {
      // Stockage sécurisé indisponible : on conserve le jeton en mémoire.
    }
  }

  Future<void> _safeClear() async {
    try {
      await _storage.deleteAll();
    } catch (_) {
      // Ignore : rien à nettoyer si le stockage est indisponible.
    }
  }
}
