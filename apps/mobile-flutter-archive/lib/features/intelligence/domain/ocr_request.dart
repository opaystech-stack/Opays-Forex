import 'package:freezed_annotation/freezed_annotation.dart';

part 'ocr_request.freezed.dart';

/// OcrKind — nature de la demande d'extraction OCR mise en File_OCR.
///
/// Ensemble **fermé** des parcours OCR de l'App_Mobile :
/// - [receipt] : Recu de dépense (Module_Depenses, R3) ;
/// - [invoice] : facture d'achat (alimentation stock, `intelligent-stock-rag-ocr`) ;
/// - [stock]   : photo d'alimentation du stock (Magasinier).
enum OcrKind {
  /// Reçu de dépense (pré-remplissage d'un Brouillon_Depense, R3.1).
  receipt,

  /// Facture d'achat (alimentation du stock).
  invoice,

  /// Photo d'alimentation du stock.
  stock,
}

/// Libellé canonique de [OcrKind] persisté en base (table `OcrQueue`).
///
/// Stable et indépendant de la locale : sert d'identifiant de persistance,
/// jamais de texte d'interface.
String ocrKindCode(OcrKind kind) {
  switch (kind) {
    case OcrKind.receipt:
      return 'RECEIPT';
    case OcrKind.invoice:
      return 'INVOICE';
    case OcrKind.stock:
      return 'STOCK';
  }
}

/// Reconstruit un [OcrKind] depuis son [ocrKindCode].
///
/// Lève [ArgumentError] si le code ne correspond à aucun type connu, garantissant
/// qu'aucune valeur hors ensemble n'entre dans le domaine.
OcrKind ocrKindFromCode(String code) {
  switch (code.toUpperCase()) {
    case 'RECEIPT':
      return OcrKind.receipt;
    case 'INVOICE':
      return OcrKind.invoice;
    case 'STOCK':
      return OcrKind.stock;
    default:
      throw ArgumentError('Type OCR non supporté: $code');
  }
}

/// OcrRequest — demande d'extraction OCR **persistée** dans la File_OCR
/// (Requirement 20).
///
/// Objet immuable décrivant une extraction OCR en attente. Conformément à
/// l'offline-first strict, la demande est persistée dans le Stockage_Local
/// (table Drift `OcrQueue`, chiffrée SQLCipher) afin de survivre à la fermeture
/// de l'App_Mobile (R20.1, R20.2) et d'être rejouée à la détection réseau
/// (R20.3, R20.4).
///
/// Double cloisonnement non négociable : chaque demande porte à la fois
/// [tenantId] (= Boss_ID) **et** [storeId] (= active_store_id) afin que le
/// filtre `(tenant_id == Boss_ID) AND (store_id == active_store_id)` puisse
/// restreindre la restauration par `TenantScope` — Requirement 20.5.
@freezed
class OcrRequest with _$OcrRequest {
  /// Construit une demande d'extraction OCR.
  const factory OcrRequest({
    /// Identifiant unique de la demande (clé primaire en file).
    required String id,

    /// Identifiant du Tenant propriétaire (= Boss_ID) — cloisonnement (R20.5).
    required String tenantId,

    /// Identifiant de la Boutique_Active (= active_store_id) — cloisonnement
    /// (R20.5).
    required String storeId,

    /// Nature de l'extraction demandée (RECEIPT | INVOICE | STOCK).
    required OcrKind kind,

    /// Chemin local de l'image à extraire (jamais une donnée réseau).
    required String localImagePath,

    /// Horodatage de création en **UTC**.
    required DateTime createdAt,

    /// Nombre de tentatives de traitement déjà effectuées ; incrémenté à chaque
    /// rejeu après échec, la demande restant en file pour retry (R20.4).
    @Default(0) int attempts,
  }) = _OcrRequest;

  const OcrRequest._();
}
