import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/services.dart' show PlatformException;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:permission_handler/permission_handler.dart';

/// MediaPickerService — sélection **réelle** de photos et de fichiers (R21).
///
/// Branchement concret des plugins natifs en remplacement des coutures de test :
/// - [pickImage] s'appuie sur `image_picker` (capture caméra ou galerie) pour
///   les parcours photo (vente, Recu, facture, stock) — R21.1 ;
/// - [pickDocument] s'appuie sur `file_picker` pour l'import de fichiers **PDF**
///   ou **Excel** — R21.2.
///
/// ## Permissions (R21.4)
/// Lorsque l'accès à l'appareil photo ou aux fichiers est refusé, les méthodes
/// lèvent une [MediaPermissionDeniedException] portant un message **en français**
/// expliquant la permission requise. L'appelant peut proposer l'ouverture des
/// réglages via [openSettings].
///
/// ## Annulation
/// Lorsque l'utilisateur annule la sélection, les méthodes retournent `null`
/// (aucune exception). Lorsqu'aucun plugin natif n'est disponible (contexte de
/// test « headless », web sans support), elles retournent également `null` afin
/// de **ne jamais bloquer ni casser** les parcours OCR existants (R21.5).
abstract class MediaPickerService {
  /// Capture/sélectionne une image réelle via `image_picker` (R21.1).
  ///
  /// [source] choisit la caméra (par défaut) ou la galerie. Retourne `null` si
  /// l'utilisateur annule. Lève [MediaPermissionDeniedException] si la permission
  /// est refusée (R21.4).
  Future<PickedImage?> pickImage({
    MediaImageSource source = MediaImageSource.camera,
  });

  /// Sélectionne un fichier réel **PDF ou Excel** via `file_picker` (R21.2).
  ///
  /// Retourne `null` si l'utilisateur annule. Lève
  /// [MediaPermissionDeniedException] si la permission est refusée (R21.4).
  Future<PickedFile?> pickDocument();

  /// Ouvre les réglages système de l'application pour permettre au Commercant
  /// d'accorder la permission refusée (R21.4). Retourne `true` si les réglages
  /// ont pu être ouverts.
  Future<bool> openSettings();
}

/// Origine d'une capture d'image (R21.1).
enum MediaImageSource {
  /// Capture via l'appareil photo.
  camera,

  /// Sélection depuis la galerie / le sélecteur de photos système.
  gallery,
}

/// Nature de la permission refusée, pour un message contextuel en français.
enum MediaPermissionKind {
  /// Accès à l'appareil photo (capture d'une photo).
  camera,

  /// Accès aux photos / à la galerie.
  photos,

  /// Accès aux fichiers / au stockage.
  storage,
}

/// Image réelle sélectionnée via `image_picker` : octets bruts + métadonnées.
class PickedImage {
  const PickedImage({
    required this.bytes,
    required this.name,
    this.mimeType,
  });

  /// Octets bruts de l'image (JPEG/PNG le plus souvent).
  final Uint8List bytes;

  /// Nom de fichier d'origine (ex. `recu.jpg`).
  final String name;

  /// Type MIME optionnel (ex. `image/jpeg`).
  final String? mimeType;
}

/// Fichier réel sélectionné via `file_picker` (PDF / Excel).
class PickedFile {
  const PickedFile({
    required this.bytes,
    required this.name,
    this.mimeType,
    this.extension,
  });

  /// Octets bruts du fichier.
  final Uint8List bytes;

  /// Nom de fichier d'origine (ex. `facture.pdf`).
  final String name;

  /// Type MIME optionnel (ex. `application/pdf`).
  final String? mimeType;

  /// Extension en minuscules sans point (ex. `pdf`, `xlsx`), si connue.
  final String? extension;
}

/// Permission d'accès appareil photo / fichiers refusée (R21.4).
///
/// Porte un [message] **en français** expliquant la permission requise. Quand
/// [permanentlyDenied] est `true`, seul un passage par les réglages système
/// (via [MediaPickerService.openSettings]) peut rétablir l'accès.
class MediaPermissionDeniedException implements Exception {
  const MediaPermissionDeniedException({
    required this.message,
    required this.kind,
    this.permanentlyDenied = false,
  });

  /// Message destiné à l'utilisateur, en français.
  final String message;

  /// Nature de la permission concernée.
  final MediaPermissionKind kind;

  /// `true` si la permission a été refusée définitivement (réglages requis).
  final bool permanentlyDenied;

  @override
  String toString() => 'MediaPermissionDeniedException($kind): $message';
}

/// Implémentation **réelle** du [MediaPickerService] adossée aux plugins natifs
/// `image_picker`, `file_picker` et `permission_handler` (R21.1, R21.2, R21.4).
///
/// Toutes les conditions matérielles sont normalisées :
/// - annulation utilisateur ⇒ `null` ;
/// - permission refusée ⇒ [MediaPermissionDeniedException] (message FR) ;
/// - plugin indisponible (test/headless/web) ⇒ `null`, sans jamais lever
///   (préservation stricte des parcours existants, R21.5).
class PluginMediaPickerService implements MediaPickerService {
  PluginMediaPickerService({
    ImagePicker? imagePicker,
    int imageMaxQuality = 85,
  })  : _imagePicker = imagePicker ?? ImagePicker(),
        _imageMaxQuality = imageMaxQuality;

  final ImagePicker _imagePicker;
  final int _imageMaxQuality;

  /// Extensions de documents acceptées pour l'import OCR/RAG (PDF + Excel).
  static const List<String> allowedDocumentExtensions = <String>[
    'pdf',
    'xls',
    'xlsx',
  ];

  static const String _cameraDeniedMessage =
      "L'accès à l'appareil photo est nécessaire pour prendre une photo. "
      'Autorisez-le dans les réglages de votre téléphone.';

  static const String _photosDeniedMessage =
      "L'accès aux photos est nécessaire pour importer une image. "
      'Autorisez-le dans les réglages de votre téléphone.';

  static const String _filesDeniedMessage =
      "L'accès aux fichiers est nécessaire pour importer un document. "
      'Autorisez-le dans les réglages de votre téléphone.';

  @override
  Future<PickedImage?> pickImage({
    MediaImageSource source = MediaImageSource.camera,
  }) async {
    final isCamera = source == MediaImageSource.camera;
    final XFile? file;
    try {
      file = await _imagePicker.pickImage(
        source: isCamera ? ImageSource.camera : ImageSource.gallery,
        imageQuality: _imageMaxQuality,
      );
    } on PlatformException catch (e) {
      if (_isPermissionDenied(e)) {
        throw MediaPermissionDeniedException(
          message: isCamera ? _cameraDeniedMessage : _photosDeniedMessage,
          kind: isCamera ? MediaPermissionKind.camera : MediaPermissionKind.photos,
          permanentlyDenied: _isPermanentlyDenied(e),
        );
      }
      // Autre condition matérielle (caméra indisponible, etc.) : non bloquant.
      return null;
    } catch (_) {
      // Plugin non enregistré / binding non initialisé / plateforme non
      // supportée (test « headless », web sans support) : sélection inopérante,
      // jamais bloquante ni levée (R21.5).
      return null;
    }

    if (file == null) return null; // Annulation utilisateur.
    final bytes = await file.readAsBytes();
    return PickedImage(
      bytes: bytes,
      name: file.name,
      mimeType: file.mimeType,
    );
  }

  @override
  Future<PickedFile?> pickDocument() async {
    final FilePickerResult? result;
    try {
      result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: allowedDocumentExtensions,
        // Charge les octets directement (offline-first : pas de dépendance à un
        // chemin de fichier temporaire qui pourrait être purgé).
        withData: true,
      );
    } on PlatformException catch (e) {
      if (_isPermissionDenied(e)) {
        throw MediaPermissionDeniedException(
          message: _filesDeniedMessage,
          kind: MediaPermissionKind.storage,
          permanentlyDenied: _isPermanentlyDenied(e),
        );
      }
      return null;
    } catch (_) {
      // Plugin non enregistré / binding non initialisé / plateforme non
      // supportée : non bloquant (R21.5).
      return null;
    }

    if (result == null || result.files.isEmpty) {
      return null; // Annulation utilisateur.
    }

    final picked = result.files.first;
    final bytes = picked.bytes;
    if (bytes == null) return null;
    return PickedFile(
      bytes: bytes,
      name: picked.name,
      extension: picked.extension?.toLowerCase(),
      mimeType: _mimeForExtension(picked.extension),
    );
  }

  @override
  Future<bool> openSettings() async {
    try {
      return await openAppSettings();
    } catch (_) {
      // permission_handler indisponible (test/headless/web) : non bloquant.
      return false;
    }
  }

  /// Détecte une erreur de permission refusée à partir du code/message natif.
  bool _isPermissionDenied(PlatformException e) {
    final code = e.code.toLowerCase();
    if (code.contains('denied') ||
        code.contains('permission') ||
        code.contains('access')) {
      return true;
    }
    final message = (e.message ?? '').toLowerCase();
    return message.contains('permission') || message.contains('denied');
  }

  /// Distingue un refus définitif (réglages requis) d'un refus ponctuel.
  bool _isPermanentlyDenied(PlatformException e) {
    final code = e.code.toLowerCase();
    return code.contains('permanent') ||
        code.contains('restricted') ||
        code.contains('never');
  }

  String? _mimeForExtension(String? extension) {
    switch (extension?.toLowerCase()) {
      case 'pdf':
        return 'application/pdf';
      case 'xls':
        return 'application/vnd.ms-excel';
      case 'xlsx':
        return 'application/'
            'vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      default:
        return null;
    }
  }
}

/// Provider du [MediaPickerService] (R21.1, R21.2, R21.4).
///
/// Branché par défaut sur l'implémentation réelle adossée aux plugins natifs.
/// Les tests peuvent surcharger ce provider avec une doublure déterministe. La
/// construction n'invoque aucun plugin : elle reste sûre en contexte « headless ».
final mediaPickerServiceProvider = Provider<MediaPickerService>(
  (ref) => PluginMediaPickerService(),
);
