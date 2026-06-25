import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:glados/glados.dart';
import 'package:opaysbiz/features/auth/application/session_controller.dart';
import 'package:opaysbiz/features/auth/data/auth_repository.dart';

/// Test basé sur les propriétés pour l'échec de connexion du `SessionController`.
///
/// **Feature: mobile-merchant-suite, Property 3**
/// *Échec de connexion sans conservation de token ni divulgation*
///
/// Pour tout identifiant rejeté par le Backend (rejet 401, erreur réseau, code
/// serveur arbitraire, ou erreur inattendue non-Dio), le `SessionController` :
/// - retourne `false` (la connexion échoue) ;
/// - ne conserve aucun token (la déconnexion défensive est invoquée, aucune
///   session valide ne subsiste) ;
/// - maintient le Commercant non authentifié (donc sur l'écran de connexion) ;
/// - expose un message d'échec **français non vide** issu d'un ensemble
///   générique fixe, **invariant** pour un même type d'échec, qui ne révèle
///   jamais quel champ est incorrect et ne divulgue ni le numéro saisi ni le
///   mot de passe.
///
/// **Validates: Requirements 2.3**

/// Faux dépôt d'authentification qui échoue toujours avec l'erreur fournie, et
/// comptabilise les appels à `logout` (purge défensive des tokens).
class _FailingAuthRepository implements AuthRepository {
  _FailingAuthRepository(this.loginError);

  /// Erreur levée systématiquement par [login].
  final Object loginError;

  /// État du Stockage_Securise simulé : une session subsiste tant que `logout`
  /// n'a pas été appelé. Démarre à `false` (aucune session avant connexion).
  bool _session = false;

  int logoutCalls = 0;

  @override
  Future<String> register(RegisterInput input) async => 'tok-register';

  @override
  Future<String> login({
    required String phone,
    required String password,
  }) async {
    // L'identifiant est systématiquement rejeté.
    // ignore: only_throw_errors
    throw loginError;
  }

  @override
  Future<bool> hasValidSession() async => _session;

  @override
  Future<void> logout() async {
    logoutCalls++;
    _session = false;
  }
}

/// Construit une [DioException] du [type] donné, avec un éventuel [status].
DioException _dio(DioExceptionType type, {int? status}) {
  final options = RequestOptions(path: '/auth/login');
  return DioException(
    requestOptions: options,
    type: type,
    response: status == null
        ? null
        : Response<dynamic>(requestOptions: options, statusCode: status),
  );
}

/// Description d'un scénario d'échec et de l'attente associée.
class _FailureCase {
  const _FailureCase(this.label, this.error, {this.isCredentialRejection = false});

  /// Libellé lisible (diagnostic d'échec de propriété).
  final String label;

  /// Erreur levée par le dépôt lors de la connexion.
  final Object error;

  /// Vrai pour le rejet d'identifiants (HTTP 401) : le message doit alors être
  /// le message générique invariant ne révélant pas le champ fautif.
  final bool isCredentialRejection;

  @override
  String toString() => label;
}

/// Message générique invariant attendu pour un rejet d'identifiants (R2.3).
const String _credentialRejectionMessage =
    'Numéro de téléphone ou mot de passe incorrect';

/// Ensemble des erreurs d'échec couvertes : 401, autres codes serveur, erreurs
/// réseau, et erreur inattendue non-Dio.
final List<_FailureCase> _failureCases = <_FailureCase>[
  _FailureCase('401 identifiants rejetés',
      _dio(DioExceptionType.badResponse, status: 401),
      isCredentialRejection: true,),
  _FailureCase('403 interdit', _dio(DioExceptionType.badResponse, status: 403)),
  _FailureCase('404 introuvable', _dio(DioExceptionType.badResponse, status: 404)),
  _FailureCase('422 invalide', _dio(DioExceptionType.badResponse, status: 422)),
  _FailureCase('500 erreur serveur', _dio(DioExceptionType.badResponse, status: 500)),
  _FailureCase('502 passerelle', _dio(DioExceptionType.badResponse, status: 502)),
  _FailureCase('réseau: connectionError', _dio(DioExceptionType.connectionError)),
  _FailureCase('réseau: connectionTimeout', _dio(DioExceptionType.connectionTimeout)),
  _FailureCase('réseau: sendTimeout', _dio(DioExceptionType.sendTimeout)),
  _FailureCase('réseau: receiveTimeout', _dio(DioExceptionType.receiveTimeout)),
  _FailureCase('réseau: badCertificate', _dio(DioExceptionType.badCertificate)),
  _FailureCase('réseau: cancel', _dio(DioExceptionType.cancel)),
  _FailureCase('réseau: unknown', _dio(DioExceptionType.unknown)),
  _FailureCase('inattendue: StateError', StateError('boom')),
  _FailureCase('inattendue: Exception', Exception('imprévu')),
];

/// Messages génériques autorisés. Chacun est une **constante indépendante des
/// identifiants saisis** (le seul élément variable, le code HTTP du message
/// serveur, provient de la réponse Backend, jamais de la saisie utilisateur).
/// Cette appartenance à un ensemble fermé garantit structurellement qu'aucun
/// numéro ni mot de passe saisi ne peut fuiter dans le message affiché.
bool _isAllowedGenericMessage(String message) {
  if (message == _credentialRejectionMessage) return true;
  if (message ==
      'Impossible de joindre le serveur. '
          'Vérifiez votre connexion réseau.') {
    return true;
  }
  if (message == 'Une erreur inattendue est survenue. Veuillez réessayer.') {
    return true;
  }
  // Erreur serveur : « Erreur du serveur (<code>). Veuillez réessayer. » où
  // <code> est le statut HTTP de la réponse (ou « ?? »), non issu de la saisie.
  final serverError = RegExp(
    r'^Erreur du serveur \((\d{3}|\?\?)\)\. Veuillez réessayer\.$',
  );
  return serverError.hasMatch(message);
}

extension _LoginFailureAny on Any {
  /// Un scénario d'échec arbitraire parmi les cas couverts.
  Generator<_FailureCase> get loginFailure => choose(_failureCases);

  /// Une chaîne non vide arbitraire (numéro de téléphone ou mot de passe).
  Generator<String> get credentialText => nonEmptyList(
        choose(
          'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+ -_@.'
              .split(''),
        ),
      ).map((chars) => chars.join());
}

void main() {
  Glados3<_FailureCase, String, String>(
    any.loginFailure,
    any.credentialText,
    any.credentialText,
    // ignore: avoid_redundant_argument_values
    ExploreConfig(numRuns: 150),
  ).test(
    'Feature: mobile-merchant-suite, Property 3 '
    '(Validates: Requirements 2.3)',
    (failure, phone, password) async {
      final repo = _FailingAuthRepository(failure.error);
      final container = ProviderContainer(
        overrides: [authRepositoryProvider.overrideWithValue(repo)],
      );
      addTearDown(container.dispose);

      final controller = container.read(sessionControllerProvider.notifier);
      await controller.whenResumed;

      final ok = await controller.signIn(phone: phone, password: password);
      final state = container.read(sessionControllerProvider);

      // 1) La connexion échoue.
      expect(ok, isFalse, reason: 'Échec attendu pour ${failure.label}');
      // 2) Le Commercant reste non authentifié → maintenu sur l'écran de login.
      expect(state.status, SessionStatus.unauthenticated,
          reason: 'Doit rester non authentifié pour ${failure.label}',);
      expect(state.submitting, isFalse);

      // 3) Aucun token conservé : purge défensive effectuée, aucune session.
      expect(repo.logoutCalls, greaterThanOrEqualTo(1),
          reason: 'La purge des tokens doit être invoquée (${failure.label})',);
      expect(await repo.hasValidSession(), isFalse,
          reason: 'Aucune session ne doit subsister (${failure.label})',);

      // 4) Message d'échec français non vide, issu de l'ensemble générique
      //    fermé (constantes indépendantes des identifiants saisis : aucune
      //    fuite possible du numéro ni du mot de passe dans le texte affiché).
      final message = state.errorMessage;
      expect(message, isNotNull);
      expect(message, isNotEmpty);
      expect(_isAllowedGenericMessage(message!), isTrue,
          reason: 'Message non générique pour ${failure.label} : "$message"',);

      // 5) Non-divulgation du champ fautif : pour un rejet d'identifiants, le
      //    message est l'unique message générique invariant qui mentionne les
      //    deux champs symétriquement, sans révéler lequel est incorrect.
      if (failure.isCredentialRejection) {
        expect(message, _credentialRejectionMessage,
            reason: 'Le rejet 401 doit afficher un message invariant '
                'ne révélant pas quel champ est incorrect',);
      }
    },
  );
}
