import 'package:speech_to_text/speech_to_text.dart';

/// Statut d'autorisation du microphone (Permission_Micro).
///
/// - [granted] : l'accès au micro est accordé, la capture vocale peut démarrer.
/// - [denied] : l'accès est refusé pour l'instant mais une nouvelle demande
///   reste possible.
/// - [permanentlyDenied] : l'utilisateur a refusé définitivement ; seule une
///   navigation manuelle vers les réglages système peut rétablir l'accès
///   (cf. [MicPermissionService.openSettings]).
enum MicPermissionStatus { granted, denied, permanentlyDenied }

/// Service de gestion de la Permission_Micro (R2.1, R2.2).
///
/// Abstraction injectable masquant le mécanisme système : la couche
/// application orchestre la demande de permission **avant** toute capture
/// vocale, sans connaître l'implémentation sous-jacente. Cela permet de
/// substituer un futur plugin de permission dédié sans modifier le contrôleur
/// ni l'UI (cohérent avec les points d'extension du design).
abstract class MicPermissionService {
  /// S'assure que la Permission_Micro est accordée, en la demandant si besoin
  /// (R2.1), et renvoie le [MicPermissionStatus] résultant.
  Future<MicPermissionStatus> ensureGranted();

  /// Ouvre les réglages système pour permettre à l'utilisateur d'accorder
  /// manuellement la permission (R2.2), typiquement après un refus définitif.
  Future<void> openSettings();
}

/// Implémentation de [MicPermissionService] adossée au paquet `speech_to_text`.
///
/// Le projet ne déclare **aucun** plugin de permission dédié (pas de
/// `permission_handler` dans `pubspec.yaml`) et la consigne est de ne pas
/// ajouter de dépendance. On s'appuie donc sur les capacités de
/// `speech_to_text` :
///
/// - [SpeechToText.hasPermission] indique si la Permission_Micro est déjà
///   accordée ;
/// - [SpeechToText.initialize] déclenche, au premier appel, la demande système
///   de permission micro et expose les erreurs (dont les refus permanents) via
///   son `onError`.
///
/// Limites assumées : `speech_to_text` ne fournit pas d'API pour ouvrir les
/// réglages système. [openSettings] est donc un point d'extension documenté
/// (no-op) que la couche présentation pourra brancher sur un plugin dédié
/// (`permission_handler`, `app_settings`) lorsqu'il sera introduit, sans
/// changer cette interface.
///
/// Le moteur [SpeechToText] est injectable pour les tests ; en production une
/// instance par défaut est utilisée.
class SpeechToTextMicPermissionService implements MicPermissionService {
  SpeechToTextMicPermissionService([SpeechToText? speech])
      : _speech = speech ?? SpeechToText();

  final SpeechToText _speech;

  @override
  Future<MicPermissionStatus> ensureGranted() async {
    // Si la permission est déjà accordée, inutile de relancer l'initialisation.
    if (await _speech.hasPermission) {
      return MicPermissionStatus.granted;
    }

    // Indique si la dernière erreur d'initialisation correspond à un refus
    // permanent (l'OS ne reproposera plus la boîte de dialogue système).
    var permanentlyDenied = false;

    // `initialize` déclenche la demande système de permission micro au premier
    // appel et renvoie `true` si la reconnaissance est disponible ET la
    // permission accordée. Les erreurs de permission sont remontées via
    // `onError` : `error.permanent == true` signale un refus définitif.
    final initialized = await _speech.initialize(
      onError: (error) {
        final isPermissionError =
            error.errorMsg.toLowerCase().contains('permission');
        if (isPermissionError && error.permanent) {
          permanentlyDenied = true;
        }
      },
    );

    if (initialized && await _speech.hasPermission) {
      return MicPermissionStatus.granted;
    }

    return permanentlyDenied
        ? MicPermissionStatus.permanentlyDenied
        : MicPermissionStatus.denied;
  }

  @override
  Future<void> openSettings() async {
    // Point d'extension documenté : `speech_to_text` n'expose pas d'API pour
    // ouvrir les réglages système et aucun plugin de permission dédié n'est
    // présent dans le projet. La navigation effective vers les réglages sera
    // fournie ultérieurement (p. ex. via `permission_handler.openAppSettings`)
    // sans modifier cette interface. No-op volontaire pour l'instant.
  }
}
