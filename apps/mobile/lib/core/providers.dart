import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'network/api_client.dart';

/// Override explicite de l'URL d'API, fourni au build via
/// `--dart-define=API_BASE_URL=...`. Vide par défaut (= pas d'override).
const String _apiBaseUrlOverride = String.fromEnvironment('API_BASE_URL');

/// Port du backend NestJS (surcouchable via `--dart-define=API_PORT=...`).
const String _apiPort = String.fromEnvironment('API_PORT', defaultValue: '3000');

/// URL de base de l'API backend, résolue à l'exécution.
///
/// Priorité :
/// 1. `--dart-define=API_BASE_URL=...` s'il est fourni (toujours gagnant) ;
/// 2. sur le **web**, on dérive l'hôte depuis l'URL qui sert l'application
///    (`Uri.base.host`) : ainsi, que l'app soit ouverte via `localhost`,
///    `192.168.1.65` ou toute autre IP du réseau, les appels d'API ciblent
///    automatiquement le même hôte sur le port backend — plus de problème de
///    `10.0.2.2` mis en cache, et compatible test PC + smartphone ;
/// 3. sinon (mobile natif), on cible l'hôte de l'émulateur Android (`10.0.2.2`).
String resolveApiBaseUrl() {
  if (_apiBaseUrlOverride.isNotEmpty) return _apiBaseUrlOverride;
  if (kIsWeb) {
    final host = Uri.base.host;
    if (host.isNotEmpty) return 'http://$host:$_apiPort';
  }
  return 'http://10.0.2.2:$_apiPort';
}

/// URL de base effective de l'API backend.
final String kApiBaseUrl = resolveApiBaseUrl();

/// Client HTTP partagé (Dio + intercepteur JWT).
final apiClientProvider = Provider<ApiClient>(
  (ref) => ApiClient(baseUrl: kApiBaseUrl),
);
