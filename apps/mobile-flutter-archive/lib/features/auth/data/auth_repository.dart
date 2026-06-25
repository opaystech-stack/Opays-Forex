import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/providers.dart';

/// Données d'inscription d'un nouveau Tenant (entreprise + compte Proprietaire),
/// transmises à `POST /auth/register`. Couche `data`, sans dépendance UI.
class RegisterInput {
  const RegisterInput({
    required this.businessName,
    required this.name,
    required this.phone,
    required this.password,
  });

  /// Nom de l'entreprise (Tenant) à créer.
  final String businessName;

  /// Nom du Commercant (Proprietaire).
  final String name;

  /// Numéro de téléphone au format international (déjà validé en amont).
  final String phone;

  /// Mot de passe en clair (transmis en HTTPS, jamais journalisé — R2.5).
  final String password;

  Map<String, dynamic> toJson() => {
        'businessName': businessName,
        'name': name,
        'phone': phone,
        'password': password,
      };
}

/// Exception métier : le numéro de téléphone est déjà associé à un Tenant
/// existant (HTTP 409 renvoyé par `POST /auth/register`). Porte un message
/// **français** prêt à afficher invitant à se connecter (R1.4).
class AccountAlreadyExistsException implements Exception {
  const AccountAlreadyExistsException([this.message = defaultMessage]);

  /// Message par défaut affiché lorsqu'un compte existe déjà pour ce numéro.
  static const String defaultMessage =
      'Ce compte existe déjà. Veuillez vous connecter.';

  /// Message destiné à l'affichage utilisateur, en français.
  final String message;

  @override
  String toString() => 'AccountAlreadyExistsException($message)';
}

/// Authentification & session (injectable pour les tests d'intégration).
///
/// Couche `data` : dépend de l'abstraction [ApiClient], sans aucun import UI.
/// La persistance des jetons s'appuie sur le stockage sécurisé *best-effort*
/// géré par [ApiClient] (cache mémoire + `flutter_secure_storage`).
abstract class AuthRepository {
  /// Inscrit un nouveau Tenant via `POST /auth/register`, persiste le jeton
  /// d'accès et le renvoie. Lève [AccountAlreadyExistsException] si le numéro
  /// est déjà enregistré (R1.4).
  Future<String> register(RegisterInput input);

  /// Connecte le Commercant via `POST /auth/login`, persiste le jeton d'accès
  /// et le renvoie.
  Future<String> login({required String phone, required String password});

  /// Vrai si une session valide (jeton d'accès non vide) est disponible dans le
  /// Stockage_Securise — permet la reprise de session sans ressaisie (R2.4).
  Future<bool> hasValidSession();

  /// Termine la session : purge les jetons (mémoire + stockage sécurisé).
  Future<void> logout();
}

/// Implémentation REST de [AuthRepository] : appels Backend Auth + persistance
/// sécurisée du jeton d'accès via [ApiClient].
class ApiAuthRepository implements AuthRepository {
  const ApiAuthRepository(this._api);

  final ApiClient _api;

  @override
  Future<String> register(RegisterInput input) async {
    try {
      final res = await _api.dio.post<Map<String, dynamic>>(
        '/auth/register',
        data: input.toJson(),
      );
      return _persistAccessToken(res.data);
    } on DioException catch (e) {
      // Le Backend renvoie 409 (ConflictException) quand le numéro est déjà
      // associé à un Tenant : on le requalifie en message français dédié (R1.4).
      if (e.response?.statusCode == 409) {
        throw const AccountAlreadyExistsException();
      }
      rethrow;
    }
  }

  @override
  Future<String> login({required String phone, required String password}) async {
    final res = await _api.dio.post<Map<String, dynamic>>(
      '/auth/login',
      data: {'phone': phone, 'password': password},
    );
    return _persistAccessToken(res.data);
  }

  @override
  Future<bool> hasValidSession() async {
    final token = await _api.readAccessToken();
    return token != null && token.isNotEmpty;
  }

  @override
  Future<void> logout() => _api.clear();

  /// Extrait le jeton d'accès de la réponse, le persiste (cache mémoire +
  /// stockage sécurisé best-effort) et le renvoie. Lève une [Exception] claire
  /// si le jeton est absent de la réponse Backend.
  Future<String> _persistAccessToken(Map<String, dynamic>? body) async {
    final token = (body?['accessToken'] as String?) ?? '';
    if (token.isEmpty) {
      throw Exception("Jeton d'accès manquant dans la réponse");
    }
    await _api.saveAccessToken(token);
    return token;
  }
}

final authRepositoryProvider = Provider<AuthRepository>(
  (ref) => ApiAuthRepository(ref.watch(apiClientProvider)),
);
