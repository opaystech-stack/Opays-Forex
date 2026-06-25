import 'dart:convert';

import 'package:drift/drift.dart';

// Accès au Stockage_Local (table Drift `CommerceProfile`, déjà étendue de
// `logoPath` + `documentRefsJson`). On n'importe pas l'entité domain
// `CommerceProfile` de la suite commerçant : aucune collision de nom à masquer.
import '../../../core/db/app_database.dart';
import '../../../core/sync/local_write.dart';
import '../../../core/sync/sync_models.dart';
import '../domain/onboarding_profile.dart';

/// RagDocumentUploader — abstraction de transmission d'un `Document_Entreprise`
/// joint au RAG_Vectoriel (R12.3 → R1).
///
/// La couche intelligence parle au Backend derrière une interface afin de rester
/// découplée de l'implémentation HTTP concrète (`IntelligenceApiClient`
/// `POST /rag/documents`) et **testable hors réseau**. Une implémentation `null`
/// signifie « aucune transmission » : l'enregistrement local reste pleinement
/// fonctionnel (offline-first), conformément au principe « le cœur ne bloque
/// jamais sur le réseau ».
// ignore: one_member_abstracts
abstract class RagDocumentUploader {
  /// Transmet la référence d'un `Document_Entreprise` joint à l'onboarding au
  /// Backend pour alimentation du RAG_Vectoriel, rattaché à la Boutique_Active.
  Future<void> upload({
    required String storeId,
    required String documentRef,
  });
}

/// OnboardingProfileRepository — persistance offline-first du profil
/// d'onboarding documentaire et transmission des documents au RAG (R12.3, R12.5).
///
/// ## Rôle
/// - Enregistre le profil d'entreprise + le logo + les références de documents
///   dans le **Stockage_Local** (table Drift `CommerceProfile`, déjà étendue de
///   `logoPath` + `documentRefsJson`) — la table n'est jamais recréée (R12.5).
/// - Enfile **exactement une** entrée `File_Sync` (`PendingSync`) par
///   enregistrement, de façon atomique avec l'écriture locale, via l'unique
///   Gatekeeper offline-first [LocalWrite] (R12.5).
/// - Transmet les `Document_Entreprise` joints au RAG_Vectoriel (R12.3 → R1) en
///   **meilleur effort**, après le commit local, sans jamais bloquer ni annuler
///   l'enregistrement local si le réseau est indisponible.
///
/// ## Offline-first (non négociable)
/// L'écriture locale + l'enfilement File_Sync forment une seule transaction
/// Drift : il est impossible d'avoir un profil local sans son entrée de sync (ou
/// l'inverse). La transmission RAG est strictement postérieure et best-effort :
/// une erreur réseau est avalée (le document reste référencé localement et sera
/// re-tentable), garantissant que l'onboarding aboutit toujours hors ligne.
///
/// ## Identité
/// Comme la suite commerçant, l'appareil ne configure qu'un seul profil actif :
/// le profil est persisté sous une clé canonique unique ([defaultProfileId]) si
/// aucun `id` explicite n'est fourni (upsert idempotent).
class OnboardingProfileRepository {
  OnboardingProfileRepository(
    this._db, {
    LocalWrite? localWrite,
    RagDocumentUploader? ragUploader,
  })  : _localWrite = localWrite ?? LocalWrite(_db),
        _ragUploader = ragUploader;

  final AppDatabase _db;
  final LocalWrite _localWrite;
  final RagDocumentUploader? _ragUploader;

  /// Clé canonique du profil d'onboarding actif de l'appareil.
  static const String defaultProfileId = 'commerce_profile';

  /// Enregistre [profile] dans le Stockage_Local et l'enfile en File_Sync, puis
  /// transmet ses `Document_Entreprise` joints au RAG (R12.3, R12.5).
  ///
  /// [storeId] est la Boutique_Active à laquelle rattacher les documents
  /// transmis au RAG (R1.2) ; il n'est pas persisté dans le profil (le profil
  /// est une configuration locale de l'appareil).
  ///
  /// Retourne le profil **normalisé** tel qu'il est persisté (id canonique
  /// appliqué si nécessaire), ce qui correspond exactement au profil relu par
  /// [load].
  Future<OnboardingProfile> save(
    OnboardingProfile profile, {
    String storeId = '',
  }) async {
    final normalized = _normalize(profile);

    // 1) Écriture locale + File_Sync, atomiques (Gatekeeper offline-first).
    await _localWrite.commitOne(
      write: () async {
        await _db.into(_db.commerceProfile).insertOnConflictUpdate(
              CommerceProfileCompanion.insert(
                id: normalized.id,
                businessType: normalized.businessType,
                employeeCountBand: normalized.employeeCountBand,
                prefsJson: Value(jsonEncode(normalized.prefs)),
                logoPath: Value(normalized.logoPath),
                documentRefsJson: Value(normalized.documentRefs),
                updatedAt: normalized.updatedAt,
              ),
            );
      },
      entity: SyncEntity.commerceProfile,
      id: normalized.id,
      data: _toSyncPayload(normalized),
      updatedAt: normalized.updatedAt,
    );

    // 2) Transmission des documents joints au RAG (best-effort, post-commit).
    await _transmitDocumentsToRag(normalized, storeId);

    return normalized;
  }

  /// Relit le profil d'onboarding depuis le Stockage_Local (R12.5).
  ///
  /// Retourne `null` si aucun profil n'a encore été enregistré sous [id].
  Future<OnboardingProfile?> load([String id = defaultProfileId]) async {
    final row = await (_db.select(_db.commerceProfile)
          ..where((t) => t.id.equals(id)))
        .getSingleOrNull();
    if (row == null) return null;
    return _fromRow(row);
  }

  /// Transmet chaque `Document_Entreprise` joint au RAG_Vectoriel (R12.3 → R1).
  ///
  /// Best-effort : toute erreur (réseau indisponible, etc.) est avalée afin de
  /// ne jamais compromettre l'enregistrement local déjà confirmé.
  Future<void> _transmitDocumentsToRag(
    OnboardingProfile profile,
    String storeId,
  ) async {
    final uploader = _ragUploader;
    if (uploader == null || profile.documentRefs.isEmpty) return;
    for (final ref in profile.documentRefs) {
      try {
        await uploader.upload(storeId: storeId, documentRef: ref);
      } catch (_) {
        // Hors ligne / échec transitoire : le document reste référencé
        // localement et pourra être re-soumis ultérieurement (R7.5).
      }
    }
  }

  /// Normalise un profil avant persistance : applique l'id canonique si
  /// nécessaire et conserve l'horodatage UTC.
  OnboardingProfile _normalize(OnboardingProfile profile) {
    final trimmedId = profile.id.trim();
    return profile.copyWith(
      id: trimmedId.isEmpty ? defaultProfileId : trimmedId,
      updatedAt: profile.updatedAt.toUtc(),
    );
  }

  /// Payload de synchronisation du profil (sans secret) pour la File_Sync.
  Map<String, dynamic> _toSyncPayload(OnboardingProfile profile) {
    return <String, dynamic>{
      'id': profile.id,
      'businessType': profile.businessType,
      'employeeCountBand': profile.employeeCountBand,
      'prefs': profile.prefs,
      'logoPath': profile.logoPath,
      'documentRefs': profile.documentRefs,
      'updatedAt': profile.updatedAt.toUtc().toIso8601String(),
    };
  }

  /// Reconstruit l'entité domain immuable depuis une ligne Drift.
  OnboardingProfile _fromRow(CommerceProfileData row) {
    return OnboardingProfile(
      id: row.id,
      businessType: row.businessType,
      employeeCountBand: row.employeeCountBand,
      prefs: _decodePrefs(row.prefsJson),
      logoPath: row.logoPath,
      // La colonne `documentRefsJson` est déjà désérialisée en `List<String>`
      // (et filtrée des chaînes vides) par le `DocumentRefsConverter` du schéma.
      documentRefs: row.documentRefsJson,
      updatedAt: row.updatedAt,
    );
  }

  /// Décode le JSON des préférences en `Map<String, String>` sûre (fail-safe).
  static Map<String, String> _decodePrefs(String prefsJson) {
    if (prefsJson.trim().isEmpty) return const <String, String>{};
    try {
      final decoded = jsonDecode(prefsJson);
      if (decoded is Map) {
        return decoded.map((key, value) => MapEntry('$key', '$value'));
      }
    } on FormatException {
      // JSON corrompu : on ignore et on retourne une map vide.
    }
    return const <String, String>{};
  }
}
