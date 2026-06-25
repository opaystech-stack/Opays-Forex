import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'auth/rbac_gate.dart';
import 'auth/session_identity.dart';
import 'db/app_database.dart';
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

/// Base de données locale chiffrée (SQLite/Drift), source de vérité primaire.
///
/// Singleton applicatif construit au démarrage (bootstrap) et injecté ici via
/// un override ; il n'y a pas de connexion par défaut afin que les tests
/// fournissent une base en mémoire et que le runtime fournisse la base chiffrée.
final appDatabaseProvider = Provider<AppDatabase>(
  (ref) => throw UnimplementedError(
    'appDatabaseProvider doit être surchargé au démarrage (bootstrap) '
    'ou dans les tests avec une instance AppDatabase.',
  ),
);

/// Identifiant du Tenant authentifié pour la session courante.
///
/// Utilisé pour l'isolation multi-tenant côté lecture locale (Boutiques,
/// clients, ventes, ...). Dérivé de l'[SessionIdentity] résolue par le
/// `SessionController` à partir du JWT : vide tant qu'aucune session n'est
/// établie, renseigné après authentification. Les tests peuvent toujours le
/// surcharger directement via `overrideWithValue`.
final currentTenantIdProvider = Provider<String>(
  (ref) => ref.watch(sessionIdentityProvider).tenantId,
);

/// Role RBAC effectif du Commercant authentifié dans la Boutique_Active.
///
/// Source de vérité pour la visibilité RBAC de l'UI ([RbacGate]) : gestion des
/// employés réservée au Propriétaire (R7.5), fonctions masquées/désactivées
/// selon le Role (R18.3). Dérivé de l'[SessionIdentity] résolue à partir du Role
/// porté par le JWT ; vaut `null` tant qu'aucune session n'a résolu de Role
/// (aucune fonction sensible n'est alors autorisée). Les tests peuvent toujours
/// le surcharger directement via `overrideWithValue`.
final currentRoleProvider = Provider<MerchantRole?>(
  (ref) => ref.watch(sessionIdentityProvider).role,
);
