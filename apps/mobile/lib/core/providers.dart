import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'network/api_client.dart';

/// URL de base de l'API backend.
///
/// Surcouchable au build via `--dart-define=API_BASE_URL=...`. Par défaut, on
/// cible l'hôte de l'émulateur Android (`10.0.2.2`) vers le port NestJS local.
const String kApiBaseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: 'http://10.0.2.2:3000',
);

/// Client HTTP partagé (Dio + intercepteur JWT).
final apiClientProvider = Provider<ApiClient>(
  (ref) => ApiClient(baseUrl: kApiBaseUrl),
);
