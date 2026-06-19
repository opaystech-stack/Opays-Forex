import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/providers.dart';

/// Authentification (injectable pour les tests d'intégration).
// ignore: one_member_abstracts
abstract class AuthRepository {
  /// Connecte l'utilisateur et renvoie le jeton d'accès.
  Future<String> login({required String phone, required String password});
}

/// Implémentation REST : `POST /auth/login`, puis stockage sécurisé du jeton.
class ApiAuthRepository implements AuthRepository {
  const ApiAuthRepository(this._api);

  final ApiClient _api;

  @override
  Future<String> login({required String phone, required String password}) async {
    final res = await _api.dio.post<Map<String, dynamic>>(
      '/auth/login',
      data: {'phone': phone, 'password': password},
    );
    final token = (res.data?['accessToken'] as String?) ?? '';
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
