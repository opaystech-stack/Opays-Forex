import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/providers.dart';

/// Source d'amorçage du stock « cold start » transmise au [OcrService].
///
/// Volontairement découplée de tout sélecteur de fichier ou de caméra
/// (`file_picker`, `image_picker`, `camera`...) : on ne transporte que les
/// octets bruts et un nom de fichier, afin que la sélection du fichier ou la
/// capture photo soit branchée plus tard sans toucher à cette couche `data`.
class OcrUpload {
  const OcrUpload({
    required this.bytes,
    required this.filename,
    this.contentType,
  });

  /// Octets bruts du document (fichier Excel/PDF) ou de la photo de facture.
  final Uint8List bytes;

  /// Nom du fichier transmis au Backend (ex. `facture.pdf`, `photo.jpg`).
  final String filename;

  /// Type MIME optionnel (ex. `application/pdf`, `image/jpeg`).
  final String? contentType;
}

/// Une ligne de produit extraite d'une facture par le Service_OCR.
class OcrInvoiceLine {
  const OcrInvoiceLine({
    required this.label,
    required this.quantity,
    required this.unitPriceMinor,
    required this.lineTotalMinor,
  });

  factory OcrInvoiceLine.fromJson(Map<String, dynamic> json) => OcrInvoiceLine(
        label: (json['label'] as String?)?.trim() ?? '',
        quantity: (json['quantity'] as num?)?.toInt() ?? 0,
        unitPriceMinor: (json['unitPriceMinor'] as num?)?.toInt() ?? 0,
        lineTotalMinor: (json['lineTotalMinor'] as num?)?.toInt() ?? 0,
      );

  /// Libellé du produit.
  final String label;

  /// Quantité extraite.
  final int quantity;

  /// Prix unitaire en plus petite unité monétaire (entier, jamais de flottant).
  final int unitPriceMinor;

  /// Total de la ligne en plus petite unité monétaire.
  final int lineTotalMinor;
}

/// Résultat structuré d'une extraction OCR de facture, miroir du contrat
/// Backend `OcrInvoiceResult` (`POST /ai/ocr/invoice`).
class OcrInvoiceResult {
  const OcrInvoiceResult({
    required this.currency,
    required this.lines,
    this.supplier,
    this.date,
    this.totalMinor,
  });

  factory OcrInvoiceResult.fromJson(Map<String, dynamic> json) {
    final rawLines = (json['lines'] as List<dynamic>?) ?? const [];
    return OcrInvoiceResult(
      supplier: json['supplier'] as String?,
      date: json['date'] as String?,
      currency: (json['currency'] as String?) ?? 'USD',
      totalMinor: (json['totalMinor'] as num?)?.toInt(),
      lines: rawLines
          .cast<Map<String, dynamic>>()
          .map(OcrInvoiceLine.fromJson)
          .toList(growable: false),
    );
  }

  /// Fournisseur identifié sur la facture, si présent.
  final String? supplier;

  /// Date de la facture (chaîne ISO renvoyée par le Backend), si présente.
  final String? date;

  /// Devise des montants extraits.
  final String currency;

  /// Total de la facture en plus petite unité monétaire, si présent.
  final int? totalMinor;

  /// Lignes de produits extraites, à réviser avant ajout au Catalogue.
  final List<OcrInvoiceLine> lines;

  /// `true` si aucune ligne de produit n'a pu être extraite (R4.5 / R5.x).
  bool get isEmpty => lines.isEmpty;
}

/// Erreur d'extraction OCR exprimée en français (jamais de secret divulgué).
class OcrException implements Exception {
  const OcrException(this.message, {this.isOffline = false});

  /// Message destiné à l'affichage utilisateur, en français.
  final String message;

  /// `true` lorsque l'échec provient d'une indisponibilité réseau : la couche
  /// application doit alors mettre la demande d'extraction en File_Sync et
  /// informer le Commercant que l'extraction sera faite au retour du réseau
  /// (R5.4), plutôt que de présenter une erreur bloquante.
  final bool isOffline;

  @override
  String toString() => 'OcrException($message, isOffline: $isOffline)';
}

/// Abstraction du Service_OCR (R4.2, R5.2).
///
/// Conformément au steering technique, les intégrations de modèles IA passent
/// toujours par une interface d'abstraction (`OcrProvider`) : on peut ainsi
/// basculer l'implémentation (OCR serveur PaddleOCR via le Backend aujourd'hui,
/// ML Kit embarqué on-device demain) sans toucher au métier ni à l'UI.
abstract class OcrService {
  /// Extrait les produits d'un fichier importé (Excel ou PDF) — R4.2.
  Future<OcrInvoiceResult> extractFromFile(OcrUpload file);

  /// Extrait les produits d'une photo de facture fournisseur — R5.2.
  Future<OcrInvoiceResult> extractFromPhoto(OcrUpload image);
}

/// Implémentation HTTP du [OcrService] s'appuyant sur le Backend NestJS via
/// `POST /ai/ocr/invoice` (PaddleOCR + NLU côté serveur).
///
/// L'`ApiClient` partagé injecte automatiquement le JWT du Tenant et la
/// compression gzip ; aucun token n'est manipulé ni journalisé ici.
class HttpOcrService implements OcrService {
  HttpOcrService(this._api);

  static const String _endpoint = '/ai/ocr/invoice';

  final ApiClient _api;

  @override
  Future<OcrInvoiceResult> extractFromFile(OcrUpload file) => _extract(file);

  @override
  Future<OcrInvoiceResult> extractFromPhoto(OcrUpload image) => _extract(image);

  /// Les deux sources (fichier et photo) partagent le même endpoint
  /// multipart : un champ `file` contenant les octets du document.
  Future<OcrInvoiceResult> _extract(OcrUpload upload) async {
    final formData = FormData.fromMap({
      'file': MultipartFile.fromBytes(
        upload.bytes,
        filename: upload.filename,
        contentType: _parseContentType(upload.contentType),
      ),
    });

    try {
      final res = await _api.dio.post<Map<String, dynamic>>(
        _endpoint,
        data: formData,
      );
      return OcrInvoiceResult.fromJson(res.data ?? const {});
    } on DioException catch (e) {
      if (_isOffline(e)) {
        throw const OcrException(
          "Pas de connexion : l'extraction sera effectuée dès le retour du réseau.",
          isOffline: true,
        );
      }
      throw const OcrException(
        "L'extraction de la facture a échoué. Veuillez réessayer ou saisir les produits manuellement.",
      );
    }
  }

  /// Distingue une indisponibilité réseau (à mettre en File_Sync) d'une erreur
  /// de traitement côté Backend.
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

/// Service_OCR partagé (abstraction interchangeable).
///
/// Branché par défaut sur l'implémentation HTTP (Backend PaddleOCR). Pour
/// basculer vers une implémentation on-device (ML Kit) ultérieurement, il
/// suffit de surcharger ce provider — le métier et l'UI restent inchangés.
final ocrServiceProvider = Provider<OcrService>(
  (ref) => HttpOcrService(ref.watch(apiClientProvider)),
);
