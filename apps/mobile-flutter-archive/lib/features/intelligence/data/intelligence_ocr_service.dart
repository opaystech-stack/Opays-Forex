import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../domain/brouillon_alimentation.dart';
import 'intelligence_api_client.dart';
import 'ocr_draft_mapper.dart';

/// OcrService (couche intelligence) — alimentation du stock par OCR (R10.2,
/// R10.4, R10.5).
///
/// `extract(file)` transmet une photo / un fichier de facture d'achat au
/// Service_OCR via `POST /ai/ocr/invoice` (PaddleOCR + NLU côté Backend), puis
/// construit un [BrouillonAlimentation] révisable à partir des Article_Extrait
/// retournés (R10.2, R10.3) — le mapping étant délégué au [OcrDraftMapper].
///
/// ## Trois issues, jamais bloquantes (offline-first non négociable)
/// 1. **Succès** ([OcrExtractionStatus.success]) : des Article_Extrait sont
///    obtenus et mappés en [BrouillonAlimentation].
/// 2. **Hors réseau** ([OcrExtractionStatus.offlineQueued]) : aucune connexion
///    n'est disponible. La demande d'extraction est placée dans la `File_Sync`
///    (via [OcrExtractionQueue]) et un message français informe que l'extraction
///    sera effectuée dès le retour du réseau (R10.4). Le cœur métier hors ligne
///    n'est jamais bloqué.
/// 3. **Extraction vide / échec** ([OcrExtractionStatus.empty] /
///    [OcrExtractionStatus.failed]) : aucun Article_Extrait n'est obtenu ; un
///    message français invite à réessayer ou à saisir les articles manuellement
///    (R10.5).
///
/// ## Désérialisation robuste (donnée non fiable)
/// La réponse OCR/Backend est traitée comme une **donnée non fiable** : le
/// service ne lève jamais sur un corps de réponse absent, vide ou mal typé. Une
/// réponse non-JSON, nulle ou inattendue est normalisée en brouillon vide
/// (issue [OcrExtractionStatus.empty]).
// ignore: one_member_abstracts
abstract class IntelligenceOcrService {
  /// Extrait les Article_Extrait d'une facture d'achat ([file]) pour la
  /// Boutique_Active [storeId] et retourne un [OcrExtractionResult].
  ///
  /// Ne lève jamais : toute condition (hors réseau, vide, échec) est exprimée
  /// par le [OcrExtractionResult.status] et un message français non bloquant.
  Future<OcrExtractionResult> extract(
    OcrFileUpload file, {
    required String storeId,
  });
}

/// Source d'extraction OCR : octets bruts + nom de fichier, découplée de tout
/// sélecteur de fichier ou de caméra (branché dans la couche UI ultérieurement).
class OcrFileUpload {
  const OcrFileUpload({
    required this.bytes,
    required this.filename,
    this.contentType,
  });

  /// Octets bruts du document (PDF/Excel) ou de la photo de facture.
  final Uint8List bytes;

  /// Nom de fichier transmis au Backend (ex. `facture.pdf`, `photo.jpg`).
  final String filename;

  /// Type MIME optionnel (ex. `application/pdf`, `image/jpeg`).
  final String? contentType;
}

/// Issue d'une demande d'extraction OCR.
enum OcrExtractionStatus {
  /// Des Article_Extrait ont été obtenus et mappés en [BrouillonAlimentation].
  success,

  /// Hors réseau : la demande a été placée dans la `File_Sync` (R10.4).
  offlineQueued,

  /// Aucun Article_Extrait obtenu sur une réponse valide (R10.5).
  empty,

  /// L'extraction a échoué côté Backend/traitement (réessayer/saisie manuelle).
  failed,
}

/// Résultat immuable et non bloquant d'une demande d'extraction OCR.
class OcrExtractionResult {
  const OcrExtractionResult._({
    required this.status,
    this.draft,
    this.message,
  });

  /// Succès : un [BrouillonAlimentation] non vide est disponible (R10.2, R10.3).
  factory OcrExtractionResult.success(BrouillonAlimentation draft) =>
      OcrExtractionResult._(
        status: OcrExtractionStatus.success,
        draft: draft,
      );

  /// Hors réseau : demande mise en `File_Sync`, message français (R10.4).
  const factory OcrExtractionResult.offlineQueued() = _OfflineQueuedResult;

  /// Extraction vide : message français réessayer/saisie manuelle (R10.5).
  const factory OcrExtractionResult.empty() = _EmptyResult;

  /// Échec d'extraction : message français réessayer/saisie manuelle (R10.5).
  const factory OcrExtractionResult.failed() = _FailedResult;

  /// Issue de l'extraction.
  final OcrExtractionStatus status;

  /// Brouillon construit en cas de succès, sinon `null`.
  final BrouillonAlimentation? draft;

  /// Message français destiné à l'utilisateur (issues non-succès), sinon `null`.
  final String? message;

  /// `true` si l'extraction a produit un brouillon exploitable.
  bool get isSuccess => status == OcrExtractionStatus.success;
}

class _OfflineQueuedResult extends OcrExtractionResult {
  const _OfflineQueuedResult()
      : super._(
          status: OcrExtractionStatus.offlineQueued,
          message: "Pas de connexion : l'extraction de la facture sera "
              'effectuée dès le retour du réseau.',
        );
}

class _EmptyResult extends OcrExtractionResult {
  const _EmptyResult()
      : super._(
          status: OcrExtractionStatus.empty,
          message: "Aucun article n'a été détecté sur la facture. Veuillez "
              'réessayer ou saisir les articles manuellement.',
        );
}

class _FailedResult extends OcrExtractionResult {
  const _FailedResult()
      : super._(
          status: OcrExtractionStatus.failed,
          message: "L'extraction de la facture a échoué. Veuillez réessayer "
              'ou saisir les articles manuellement.',
        );
}

/// Demande d'extraction OCR différée, placée en `File_Sync` quand le réseau est
/// indisponible (R10.4). Conserve les octets de la facture afin que l'extraction
/// puisse être rejouée à l'identique dès le retour du réseau.
class PendingOcrExtraction {
  PendingOcrExtraction({
    required this.storeId,
    required this.bytes,
    required this.filename,
    this.contentType,
    DateTime? queuedAt,
  }) : queuedAt = queuedAt ?? DateTime.now().toUtc();

  /// Boutique_Active de destination du futur Brouillon_Alimentation.
  final String storeId;

  /// Octets bruts de la facture à ré-extraire au retour du réseau.
  final Uint8List bytes;

  /// Nom de fichier d'origine.
  final String filename;

  /// Type MIME optionnel.
  final String? contentType;

  /// Horodatage UTC de mise en file (ordre d'attente).
  final DateTime queuedAt;
}

/// Abstraction de mise en `File_Sync` d'une demande d'extraction OCR hors réseau
/// (R10.4). Découplée du mécanisme de persistance : l'implémentation de
/// production s'appuie sur la `File_Sync` offline-first (`PendingSync`) câblée à
/// l'amorçage de l'app, tandis que les tests injectent une implémentation factice.
// ignore: one_member_abstracts
abstract class OcrExtractionQueue {
  /// Place une demande d'extraction différée dans la `File_Sync`.
  Future<void> enqueue(PendingOcrExtraction extraction);
}

/// Implémentation HTTP du [IntelligenceOcrService] s'appuyant sur le Backend via
/// `POST /ai/ocr/invoice`, avec repli `File_Sync` hors réseau.
///
/// Réutilise (sans les recréer) le [IntelligenceApiClient] (transport `Dio` +
/// injection du token via `SecureTokenStore`, sans fuite en log) et le
/// [OcrDraftMapper] (mapping réponse → [BrouillonAlimentation]).
class HttpIntelligenceOcrService implements IntelligenceOcrService {
  HttpIntelligenceOcrService({
    required IntelligenceApiClient apiClient,
    required OcrExtractionQueue extractionQueue,
    OcrDraftMapper mapper = const OcrDraftMapper(),
  })  : _apiClient = apiClient,
        _queue = extractionQueue,
        _mapper = mapper;

  /// Endpoint du Service_OCR (miroir du contrat `mobile-merchant-suite`).
  static const String endpoint = '/ai/ocr/invoice';

  final IntelligenceApiClient _apiClient;
  final OcrExtractionQueue _queue;
  final OcrDraftMapper _mapper;

  @override
  Future<OcrExtractionResult> extract(
    OcrFileUpload file, {
    required String storeId,
  }) async {
    final Map<String, dynamic> body;
    try {
      final formData = FormData.fromMap(<String, dynamic>{
        'file': MultipartFile.fromBytes(
          file.bytes,
          filename: file.filename,
          contentType: _parseContentType(file.contentType),
        ),
      });
      final response = await _apiClient.dio.post<dynamic>(
        endpoint,
        data: formData,
      );
      body = _asMap(response.data);
    } on DioException catch (e) {
      if (_isOffline(e)) {
        // Hors réseau : on défère l'extraction dans la File_Sync sans bloquer
        // le cœur métier (R10.4, offline-first non négociable).
        await _queue.enqueue(
          PendingOcrExtraction(
            storeId: storeId,
            bytes: file.bytes,
            filename: file.filename,
            contentType: file.contentType,
          ),
        );
        return const OcrExtractionResult.offlineQueued();
      }
      // Erreur de traitement Backend : réessayer / saisie manuelle (R10.5).
      return const OcrExtractionResult.failed();
    }

    final draft = _mapper.toDraft(body, storeId: storeId);
    if (draft.items.isEmpty) {
      // Aucun Article_Extrait obtenu : réessayer / saisie manuelle (R10.5).
      return const OcrExtractionResult.empty();
    }
    return OcrExtractionResult.success(draft);
  }

  /// Distingue une indisponibilité réseau (→ File_Sync) d'une erreur de
  /// traitement côté Backend.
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

  /// Normalise un corps de réponse non fiable en `Map<String, dynamic>`.
  ///
  /// Tolère un corps nul, une `Map` faiblement typée ou une chaîne JSON ; toute
  /// valeur inattendue retombe sur une map vide (issue extraction vide).
  static Map<String, dynamic> _asMap(dynamic data) {
    if (data is Map<String, dynamic>) return data;
    if (data is Map) {
      return data.map((key, value) => MapEntry('$key', value));
    }
    if (data is String && data.trim().isNotEmpty) {
      try {
        final decoded = jsonDecode(data);
        if (decoded is Map) {
          return decoded.map((key, value) => MapEntry('$key', value));
        }
      } on FormatException {
        // Corps non-JSON : traité comme extraction vide.
      }
    }
    return <String, dynamic>{};
  }

  DioMediaType? _parseContentType(String? contentType) {
    if (contentType == null || contentType.isEmpty) return null;
    final parts = contentType.split('/');
    if (parts.length != 2) return null;
    return DioMediaType(parts[0], parts[1]);
  }
}

/// Provider de la `File_Sync` d'extractions OCR différées (R10.4).
///
/// Doit être **surchargé à l'amorçage de l'app** par une implémentation
/// persistante adossée à la `File_Sync` offline-first (`PendingSync`), au même
/// titre que `appDatabaseProvider`. Laisser ce provider non surchargé est une
/// erreur de configuration : on lève explicitement plutôt que de perdre
/// silencieusement une demande d'extraction.
final intelligenceOcrExtractionQueueProvider = Provider<OcrExtractionQueue>(
  (ref) => throw UnimplementedError(
    'intelligenceOcrExtractionQueueProvider doit être surchargé à '
    "l'amorçage (bootstrap) avec une implémentation adossée à la File_Sync.",
  ),
);

/// Service_OCR de la couche intelligence (abstraction interchangeable).
///
/// Branché par défaut sur l'implémentation HTTP (Backend PaddleOCR via
/// `POST /ai/ocr/invoice`) réutilisant le [IntelligenceApiClient] et le
/// [OcrDraftMapper]. Pour basculer vers une implémentation on-device (ML Kit)
/// ultérieurement, il suffit de surcharger ce provider.
final intelligenceOcrServiceProvider = Provider<IntelligenceOcrService>(
  (ref) => HttpIntelligenceOcrService(
    apiClient: ref.watch(intelligenceApiClientProvider),
    extractionQueue: ref.watch(intelligenceOcrExtractionQueueProvider),
  ),
);
