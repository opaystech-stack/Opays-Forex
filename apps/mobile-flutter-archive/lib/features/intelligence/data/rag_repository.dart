import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../voice_sale/application/voice_first_controller.dart'
    show voiceFirstSttProvider, voiceFirstTtsProvider;
import '../../voice_sale/data/stt_provider.dart';
import '../../voice_sale/data/tts_provider.dart';
import '../domain/rag_usage.dart';
import 'intelligence_api_client.dart';

/// Type de Requete_IA adressée au RAG :
/// - [document] : recherche sémantique vectorielle sur les Document_Entreprise ;
/// - [data] : réponse métier (RAG structuré, NL → SQL paramétré côté Backend).
enum RagQueryType {
  /// RAG vectoriel (documents).
  document,

  /// RAG structuré (données métier).
  data;

  /// Valeur transmise au Backend dans le corps `POST /rag/ask`.
  String get wire => this == RagQueryType.document ? 'document' : 'data';
}

/// ReponseIa — modèle de présentation d'une Reponse_IA (R3.2, R3.4, R3.5).
///
/// Restitue le texte de la réponse produite par le Backend (RAG vectoriel ou
/// structuré), ses sources éventuelles, l'indicateur « aucune information » et,
/// pour une Requete_IA vocale, l'indication que la réponse a été énoncée via le
/// [TtsProvider] ([spoken]).
///
/// Désérialisation robuste (entrée Backend traitée comme **donnée non fiable**) :
/// [ReponseIa.fromJson] tolère les champs absents/mal typés sans jamais lever.
class ReponseIa {
  /// Construit une Reponse_IA explicite.
  const ReponseIa({
    required this.answer,
    this.sources = const <String>[],
    this.empty = false,
    this.spoken = false,
  });

  /// Construit une [ReponseIa] depuis un JSON Backend de façon tolérante.
  ///
  /// Contrat attendu (miroir de `AiAnswer`) :
  /// ```json
  /// { "answer": "…", "sources": ["doc-1"], "empty": false }
  /// ```
  /// Tout champ absent/mal typé retombe sur une valeur sûre ; `empty` est
  /// dérivé de l'absence de texte lorsqu'il n'est pas fourni explicitement.
  factory ReponseIa.fromJson(Map<String, dynamic> json) {
    final rawAnswer = json['answer'];
    final answer = rawAnswer is String ? rawAnswer.trim() : '';
    final rawSources = json['sources'];
    final sources = rawSources is List
        ? rawSources
            .whereType<String>()
            .map((source) => source.trim())
            .where((source) => source.isNotEmpty)
            .toList(growable: false)
        : const <String>[];
    final rawEmpty = json['empty'];
    final empty = rawEmpty is bool ? rawEmpty : answer.isEmpty;
    return ReponseIa(answer: answer, sources: sources, empty: empty);
  }

  /// Texte de la Reponse_IA en français destiné à l'affichage.
  final String answer;

  /// Références des Chunks/sources ayant fondé la réponse (peut être vide).
  final List<String> sources;

  /// `true` lorsque le Backend signale qu'aucune information correspondante
  /// n'est disponible (R3.4).
  final bool empty;

  /// `true` si la réponse a effectivement été énoncée via le [TtsProvider]
  /// (restitution vocale d'une Requete_IA vocale, R3.5).
  final bool spoken;

  /// Copie marquant la réponse comme énoncée (ou non) via le TTS.
  ReponseIa withSpoken({required bool spoken}) => ReponseIa(
        answer: answer,
        sources: sources,
        empty: empty,
        spoken: spoken,
      );

  @override
  String toString() =>
      'ReponseIa(empty: $empty, spoken: $spoken, sources: ${sources.length})';
}

/// Résultat de l'import d'un Document_Entreprise (`POST /rag/documents`),
/// miroir du contrat Backend `IngestResult` (R1.4).
class RagImportResult {
  /// Construit un résultat d'import explicite.
  const RagImportResult({
    required this.documentId,
    required this.status,
    this.usage,
  });

  /// Désérialise le résultat d'import de façon tolérante.
  factory RagImportResult.fromJson(Map<String, dynamic> json) {
    final rawUsage = json['usage'];
    return RagImportResult(
      documentId: json['documentId'] is String
          ? (json['documentId'] as String).trim()
          : '',
      status: json['status'] is String ? (json['status'] as String).trim() : '',
      usage: rawUsage is Map<String, dynamic>
          ? RagUsage.fromJson(rawUsage)
          : null,
    );
  }

  /// Identifiant du Document_Entreprise indexé.
  final String documentId;

  /// Statut retourné (ex. `INDEXED` ⇒ interrogeable).
  final String status;

  /// Volume RAG consommé après l'import, si fourni par le Backend.
  final RagUsage? usage;

  /// `true` si le document est indexé et interrogeable.
  bool get isIndexed => status.toUpperCase() == 'INDEXED';
}

/// Document à importer pour alimenter le RAG_Vectoriel (`POST /rag/documents`).
///
/// Volontairement découplé de tout sélecteur de fichier (`file_picker`...) : on
/// ne transporte que les octets bruts et un nom de fichier, afin que la
/// sélection soit branchée dans la couche UI sans toucher à cette couche `data`.
class RagDocumentUpload {
  /// Construit un document à téléverser.
  const RagDocumentUpload({
    required this.bytes,
    required this.filename,
    this.contentType,
  });

  /// Octets bruts du document (PDF/PNG/JPEG).
  final Uint8List bytes;

  /// Nom du fichier transmis au Backend (ex. `politique.pdf`).
  final String filename;

  /// Type MIME optionnel (ex. `application/pdf`, `image/png`).
  final String? contentType;
}

/// Erreur RAG exprimée en français (jamais de secret divulgué).
class RagException implements Exception {
  /// Construit une erreur RAG affichable.
  const RagException(this.message, {this.isOffline = false});

  /// Message destiné à l'affichage utilisateur, en français.
  final String message;

  /// `true` lorsque l'échec provient d'une indisponibilité réseau : la fonction
  /// intelligente nécessite Internet (R7.4), sans bloquer le cœur métier hors
  /// ligne (propriété du repository cœur, hors périmètre 7.5).
  final bool isOffline;

  @override
  String toString() => 'RagException($message, isOffline: $isOffline)';
}

/// Message français standard signalant qu'une fonction intelligente nécessite
/// Internet (R7.4). Le cœur métier (vente, stock) reste accessible hors ligne.
const String kRagOfflineMessage =
    'Cette fonction intelligente nécessite Internet. '
    'La vente et le stock restent disponibles hors ligne.';

/// Message français standard d'échec serveur d'une fonction intelligente.
const String kRagFailureMessage =
    'La fonction intelligente a échoué. Veuillez réessayer plus tard.';

/// RagRepository — accès aux fonctions intelligentes RAG côté App_Mobile (R7).
///
/// Orchestre les appels Backend `POST /rag/ask`, `POST /rag/documents` et
/// `GET /rag/usage` via l'[IntelligenceApiClient] (qui joint automatiquement le
/// token du `SecureTokenStore` à chaque appel, R16.4) et restitue la Reponse_IA
/// à l'écran **et** à la voix.
///
/// ## Frontière réseau & abstractions vocales (R7.2, R7.6)
/// - La capture vocale (parole → texte) passe **exclusivement** par le
///   [SttProvider] (sur l'appareil) ; seul le **texte** de la Requete_IA est
///   transmis au Backend (R7.2). Aucun service STT/TTS cloud n'est appelé
///   directement (R7.6) — la frontière réseau cloud est franchie uniquement par
///   le Backend.
/// - La restitution vocale (texte → parole) d'une Reponse_IA passe
///   **exclusivement** par le [TtsProvider] (R3.5, R7.6).
///
/// ## Robustesse (entrée non fiable, hors ligne)
/// Les réponses JSON sont désérialisées de façon tolérante (jamais de crash sur
/// un champ absent/mal typé). En l'absence de réseau, les appels lèvent une
/// [RagException] `isOffline` portant un message français ; le TTS indisponible
/// n'interrompt jamais l'affichage.
class RagRepository {
  /// Construit le repository autour de ses dépendances injectables.
  RagRepository({
    required IntelligenceApiClient apiClient,
    required TtsProvider ttsProvider,
    required SttProvider sttProvider,
  })  : _api = apiClient,
        _tts = ttsProvider,
        _stt = sttProvider;

  static const String _askEndpoint = '/rag/ask';
  static const String _assistantAskEndpoint = '/ai/ask';
  static const String _documentsEndpoint = '/rag/documents';
  static const String _usageEndpoint = '/rag/usage';

  final IntelligenceApiClient _api;
  final TtsProvider _tts;
  final SttProvider _stt;

  /// Pose une Requete_IA **documentaire** (RAG vectoriel) → `POST /rag/ask`.
  ///
  /// Si [spoken] est `true` (Requete_IA vocale), la Reponse_IA est énoncée via
  /// le [TtsProvider] **et** retournée pour affichage (R3.5).
  Future<ReponseIa> askDocument(
    String question, {
    bool spoken = false,
    String localeId = kDefaultSttLocaleId,
  }) =>
      _ask(question, RagQueryType.document, spoken: spoken, localeId: localeId);

  /// Pose une Requete_IA **métier** (RAG structuré) → `POST /rag/ask`.
  ///
  /// Si [spoken] est `true`, la Reponse_IA est énoncée via le [TtsProvider] et
  /// retournée pour affichage (R3.5).
  Future<ReponseIa> askData(
    String question, {
    bool spoken = false,
    String localeId = kDefaultSttLocaleId,
  }) =>
      _ask(question, RagQueryType.data, spoken: spoken, localeId: localeId);

  /// Pose une Requete_IA à l'assistant unifié via la `Barre_Recherche_Unique`
  /// → `POST /ai/ask` (R11.3, R12).
  ///
  /// Contrairement à [askDocument]/[askData], **aucune indication de source**
  /// n'est transmise au Backend : le corps de la requête ne contient que la
  /// `question` (R11.2, R11.3). C'est le `Routeur_Semantique` côté Backend qui
  /// décide seul de la source RAG (R12.1) et renvoie la Reponse_IA en français
  /// sans révéler la mécanique interne.
  ///
  /// Si [spoken] est `true` (Requete_IA vocale), la Reponse_IA non vide est
  /// énoncée via le [TtsProvider] **et** retournée pour affichage (R3.5,
  /// dégradation gracieuse : un TTS indisponible n'interrompt jamais l'affichage).
  Future<ReponseIa> askAssistant(
    String question, {
    bool spoken = false,
    String localeId = kDefaultSttLocaleId,
  }) async {
    final answer = await _online(() async {
      final res = await _api.dio.post<Map<String, dynamic>>(
        _assistantAskEndpoint,
        // Aucune indication de source (R11.3) : seul le texte de la question
        // est transmis. Le Cloisonnement est dérivé du token côté Backend.
        data: <String, dynamic>{'question': question},
      );
      return ReponseIa.fromJson(res.data ?? const <String, dynamic>{});
    });

    if (spoken && answer.answer.isNotEmpty) {
      final didSpeak = await _speak(answer.answer, localeId);
      return answer.withSpoken(spoken: didSpeak);
    }
    return answer;
  }

  Future<ReponseIa> _ask(
    String question,
    RagQueryType type, {
    required bool spoken,
    required String localeId,
  }) async {
    final answer = await _online(() async {
      final res = await _api.dio.post<Map<String, dynamic>>(
        _askEndpoint,
        data: <String, dynamic>{'question': question, 'type': type.wire},
      );
      return ReponseIa.fromJson(res.data ?? const <String, dynamic>{});
    });

    // Restitution vocale (R3.5) : on énonce la Reponse_IA non vide via le TTS,
    // puis on retourne la réponse pour affichage. Une indisponibilité du TTS
    // n'interrompt jamais l'affichage.
    if (spoken && answer.answer.isNotEmpty) {
      final didSpeak = await _speak(answer.answer, localeId);
      return answer.withSpoken(spoken: didSpeak);
    }
    return answer;
  }

  /// Importe un Document_Entreprise pour alimenter le RAG_Vectoriel
  /// (`POST /rag/documents`, R1.2). Le `tenant_id` est joint par le token ; le
  /// [storeId] de la Boutique_Active est transmis dans la requête.
  Future<RagImportResult> importDocument(
    RagDocumentUpload file, {
    required String storeId,
  }) {
    return _online(() async {
      final formData = FormData.fromMap(<String, dynamic>{
        'storeId': storeId,
        'file': MultipartFile.fromBytes(
          file.bytes,
          filename: file.filename,
          contentType: _parseContentType(file.contentType),
        ),
      });
      final res = await _api.dio.post<Map<String, dynamic>>(
        _documentsEndpoint,
        data: formData,
      );
      return RagImportResult.fromJson(res.data ?? const <String, dynamic>{});
    });
  }

  /// Consulte le volume RAG consommé et le Quota_RAG du plan (`GET /rag/usage`,
  /// R2.5).
  Future<RagUsage> usage() {
    return _online(() async {
      final res = await _api.dio.get<Map<String, dynamic>>(_usageEndpoint);
      return RagUsage.fromJson(res.data ?? const <String, dynamic>{});
    });
  }

  /// Capture une Requete_IA **vocale** sur l'appareil via le [SttProvider] et
  /// retourne le **texte** final transcrit (R7.2, R7.6).
  ///
  /// La voix ne quitte jamais l'appareil : seul le texte sera ensuite transmis
  /// au Backend par [askDocument]/[askData]. Retourne `null` si le STT est
  /// indisponible ou si aucun texte n'a été reconnu.
  Future<String?> captureSpokenQuestion({
    String localeId = kDefaultSttLocaleId,
  }) async {
    if (!await _stt.isAvailable()) return null;
    String? transcript;
    await for (final event in _stt.listen(localeId: localeId)) {
      transcript = event.transcript;
      if (event.isFinal) break;
    }
    final text = transcript?.trim();
    return (text == null || text.isEmpty) ? null : text;
  }

  /// Énonce [text] via le [TtsProvider] sans jamais bloquer ni lever : retourne
  /// `true` si la synthèse a effectivement eu lieu (R3.5, dégradation gracieuse).
  Future<bool> _speak(String text, String localeId) async {
    try {
      if (!await _tts.isAvailable()) return false;
      await _tts.speak(text, localeId: localeId);
      return true;
    } catch (_) {
      // Le TTS indisponible/défaillant ne doit jamais interrompre l'affichage.
      return false;
    }
  }

  /// Exécute un appel intelligent en ligne en traduisant les échecs réseau en
  /// [RagException] françaises (hors ligne vs échec serveur).
  Future<T> _online<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on DioException catch (e) {
      if (_isOffline(e)) {
        throw const RagException(kRagOfflineMessage, isOffline: true);
      }
      throw const RagException(kRagFailureMessage);
    }
  }

  /// Distingue une indisponibilité réseau d'une erreur de traitement Backend.
  bool _isOffline(DioException e) {
    switch (e.type) {
      case DioExceptionType.connectionError:
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
        return true;
      case DioExceptionType.badResponse:
      case DioExceptionType.badCertificate:
      case DioExceptionType.cancel:
      case DioExceptionType.unknown:
        return false;
    }
  }

  DioMediaType? _parseContentType(String? contentType) {
    if (contentType == null || contentType.isEmpty) return null;
    final parts = contentType.split('/');
    if (parts.length != 2) return null;
    return DioMediaType(parts[0], parts[1]);
  }
}

/// Provider Riverpod du [RagRepository], câblé sur l'[IntelligenceApiClient] et
/// les abstractions vocales voice-first (`SttProvider`/`TtsProvider`, R7.6).
final ragRepositoryProvider = Provider<RagRepository>(
  (ref) => RagRepository(
    apiClient: ref.watch(intelligenceApiClientProvider),
    ttsProvider: ref.watch(voiceFirstTtsProvider),
    sttProvider: ref.watch(voiceFirstSttProvider),
  ),
);
