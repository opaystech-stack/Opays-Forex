import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart' show immutable;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/session_identity.dart';
import '../../../core/providers.dart';
import '../data/auth_repository.dart';

/// Statut de la session d'authentification de l'App_Mobile.
///
/// - [unknown] : état initial tant que la reprise de session n'a pas abouti
///   (le Stockage_Securise n'a pas encore été interrogé) — R2.4 ;
/// - [authenticated] : une session valide est disponible, l'écran principal
///   peut être ouvert (R2.2, R2.4) ;
/// - [unauthenticated] : aucune session valide, l'écran de connexion est affiché.
enum SessionStatus { unknown, authenticated, unauthenticated }

/// État immuable de la session exposé à la couche `presentation`.
///
/// Porte le [status], un indicateur [submitting] pendant une tentative de
/// connexion, et un éventuel [errorMessage] **français** d'échec de connexion.
/// Conformément au Requirement 2.3 et au steering sécurité (OWASP A07), le
/// message d'échec est générique et ne révèle jamais quel champ est incorrect.
@immutable
class SessionState {
  const SessionState({
    required this.status,
    this.submitting = false,
    this.errorMessage,
  });

  /// État initial : session inconnue tant que la reprise n'a pas abouti.
  const SessionState.unknown()
      : status = SessionStatus.unknown,
        submitting = false,
        errorMessage = null;

  /// Statut courant de la session.
  final SessionStatus status;

  /// Vrai pendant une tentative de connexion en cours.
  final bool submitting;

  /// Message d'échec français à afficher, ou `null` si aucun.
  final String? errorMessage;

  bool get isAuthenticated => status == SessionStatus.authenticated;

  SessionState copyWith({
    SessionStatus? status,
    bool? submitting,
    String? errorMessage,
    bool clearError = false,
  }) {
    return SessionState(
      status: status ?? this.status,
      submitting: submitting ?? this.submitting,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    );
  }
}

/// Contrôleur de session (couche `application`, Riverpod).
///
/// Responsabilités :
/// - **Reprise de session au démarrage** (R2.4) : si des jetons valides existent
///   dans le Stockage_Securise, la session passe à [SessionStatus.authenticated]
///   sans redemander les identifiants ;
/// - **Connexion** (R2.1, R2.2) : délègue à [AuthRepository.login] ; en cas de
///   succès, persiste l'état authentifié ;
/// - **Gestion d'échec de connexion** (R2.3) : en cas de rejet, garantit qu'aucun
///   jeton n'est conservé, maintient l'utilisateur déconnecté (donc sur l'écran
///   de connexion) et expose un message **générique** en français qui ne révèle
///   pas quel champ est incorrect ;
/// - **Déconnexion** : purge les jetons et revient à l'écran de connexion.
///
/// Ne contient aucune dépendance UI : la `presentation` observe [SessionState].
class SessionController extends Notifier<SessionState> {
  Future<void>? _resuming;

  @override
  SessionState build() {
    // Lance la reprise de session de façon asynchrone ; l'état part de
    // `unknown` puis bascule vers authenticated/unauthenticated (R2.4).
    _resuming = _resume();
    return const SessionState.unknown();
  }

  /// Future de la reprise de session en cours, ou un future déjà complété si la
  /// reprise est terminée. Utile pour attendre la fin de la reprise en test.
  Future<void> get whenResumed => _resuming ?? Future<void>.value();

  AuthRepository get _repo => ref.read(authRepositoryProvider);

  /// Résout l'identité de session (Tenant + Role RBAC) à partir du jeton d'accès
  /// courant (revendications du JWT) et la publie via [sessionIdentityProvider],
  /// alimentant l'isolation multi-tenant ([currentTenantIdProvider]) et la
  /// visibilité RBAC de l'UI ([currentRoleProvider]).
  ///
  /// **Best-effort et non bloquant** : invoqué en tâche de fond après la bascule
  /// à l'état authentifié, il ne doit jamais retarder l'ouverture de l'écran
  /// principal. Toute anomalie (jeton absent/illisible, stockage indisponible,
  /// portée déjà disposée) est ignorée et laisse l'identité inchangée/vide.
  Future<void> _refreshIdentity() async {
    try {
      final token = await ref.read(apiClientProvider).readAccessToken();
      ref.read(sessionIdentityProvider.notifier).state =
          SessionIdentity.fromAccessToken(token);
    } catch (_) {
      // Best-effort : aucune erreur d'identité ne doit perturber la session.
    }
  }

  /// Réinitialise l'identité de session (déconnexion / échec).
  void _clearIdentity() {
    try {
      ref.read(sessionIdentityProvider.notifier).state = SessionIdentity.empty;
    } catch (_) {
      // Best-effort.
    }
  }

  /// Reprise de session : interroge le Stockage_Securise via le dépôt et
  /// positionne le statut en conséquence (R2.4). Tolérant aux erreurs : tout
  /// échec d'accès au stockage est traité comme « non authentifié ».
  Future<void> _resume() async {
    try {
      final valid = await _repo.hasValidSession();
      state = SessionState(
        status:
            valid ? SessionStatus.authenticated : SessionStatus.unauthenticated,
      );
      // Résolution de l'identité en tâche de fond : ne bloque jamais la bascule
      // d'état ci-dessus (offline-first, jamais de chargement bloquant).
      if (valid) {
        unawaited(_refreshIdentity());
      } else {
        _clearIdentity();
      }
    } catch (_) {
      _clearIdentity();
      state = const SessionState(status: SessionStatus.unauthenticated);
    }
  }

  /// Tente la connexion du Commercant (R2.1, R2.2, R2.3).
  ///
  /// Retourne `true` si la connexion a réussi. En cas d'échec, garantit qu'aucun
  /// jeton n'est conservé, reste en état non authentifié et renseigne un message
  /// d'échec générique en français (sans divulguer le champ fautif — R2.3).
  Future<bool> signIn({required String phone, required String password}) async {
    state = state.copyWith(submitting: true, clearError: true);
    try {
      await _repo.login(phone: phone, password: password);
      state = const SessionState(status: SessionStatus.authenticated);
      // Identité (Tenant + Role) résolue en tâche de fond, sans bloquer l'UI.
      unawaited(_refreshIdentity());
      return true;
    } on DioException catch (e) {
      await _ensureNoToken();
      state = SessionState(
        status: SessionStatus.unauthenticated,
        errorMessage: _messageForDioError(e),
      );
      return false;
    } catch (_) {
      await _ensureNoToken();
      state = const SessionState(
        status: SessionStatus.unauthenticated,
        errorMessage: 'Une erreur inattendue est survenue. Veuillez réessayer.',
      );
      return false;
    }
  }

  /// Marque la session comme authentifiée (ex. après une inscription réussie qui
  /// a déjà persisté les jetons), afin que l'écran principal s'ouvre (R2.2).
  ///
  /// Résout également l'identité de session (Tenant + Role) depuis le jeton
  /// persisté, de façon opportuniste (sans bloquer l'ouverture de l'écran).
  void markAuthenticated() {
    state = const SessionState(status: SessionStatus.authenticated);
    unawaited(_refreshIdentity());
  }

  /// Termine la session : purge les jetons et revient à l'écran de connexion.
  Future<void> signOut() async {
    await _ensureNoToken();
    _clearIdentity();
    state = const SessionState(status: SessionStatus.unauthenticated);
  }

  /// Garantit qu'aucun jeton n'est conservé après un échec (R2.3) ou une
  /// déconnexion. La purge est best-effort et ne doit jamais lever.
  Future<void> _ensureNoToken() async {
    try {
      await _repo.logout();
    } catch (_) {
      // Purge best-effort : un échec ne doit pas masquer le message d'échec.
    }
  }

  /// Traduit une [DioException] en message utilisateur **français**.
  ///
  /// Le rejet d'identifiants (HTTP 401) renvoie un message **générique** qui ne
  /// révèle pas quel champ est incorrect (R2.3, OWASP A07). Les autres cas
  /// (réseau injoignable, erreur serveur) restent distincts pour guider le
  /// Commercant sans divulguer d'information sensible.
  String _messageForDioError(DioException e) {
    switch (e.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.connectionError:
      case DioExceptionType.badCertificate:
      case DioExceptionType.cancel:
      case DioExceptionType.unknown:
        return 'Impossible de joindre le serveur. '
            'Vérifiez votre connexion réseau.';
      case DioExceptionType.badResponse:
        if (e.response?.statusCode == 401) {
          return 'Numéro de téléphone ou mot de passe incorrect';
        }
        return 'Erreur du serveur (${e.response?.statusCode ?? '??'}). '
            'Veuillez réessayer.';
    }
  }
}

/// Fournit l'état de session et le contrôleur associé à la couche présentation.
final sessionControllerProvider =
    NotifierProvider<SessionController, SessionState>(SessionController.new);
