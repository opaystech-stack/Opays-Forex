import 'dart:convert';

import 'package:drift/drift.dart';

// `app_database.dart` expose une table Drift également nommée `CommerceProfile`
// qui entrerait en collision avec l'entité domain du même nom. On masque le nom
// de la table : le repository n'utilise que `CommerceProfileCompanion`,
// `CommerceProfileData` et l'accesseur `_db.commerceProfile`.
import '../../../core/db/app_database.dart' hide CommerceProfile;
import '../../../domain/entities/commerce_profile.dart';

/// Valeurs par défaut documentées du Profil_Commerce (R3.4).
///
/// Lorsqu'une question facultative du Questionnaire_Personnalisation est ignorée
/// (réponse absente ou vide), l'App_Mobile applique la valeur par défaut
/// documentée ci-dessous, puis poursuit l'Onboarding. Ces valeurs sont alignées
/// sur le `ProfileConfigMapper` (domain) :
/// - `businessType` non reconnu/vide → catégorie `general` ;
/// - `employeeCountBand` non reconnu/vide → tranche `solo`.
class ProfileDefaults {
  const ProfileDefaults._();

  /// Type de commerce par défaut (mappé sur `BusinessCategory.general`).
  static const String businessType = 'general';

  /// Tranche d'effectif par défaut (mappée sur `StaffBand.solo`, R3.4).
  static const String employeeCountBand = 'solo';
}

/// ProfileRepository — persistance offline-first du Profil_Commerce (R3.2, R3.4).
///
/// ## Rôle
/// - Enregistre le `CommerceProfile` issu du Questionnaire_Personnalisation dans
///   le Stockage_Local (SQLite/Drift) et le relit à l'identique (round-trip,
///   Property 5 / R3.2).
/// - Applique les valeurs par défaut documentées ([ProfileDefaults]) aux
///   questions facultatives ignorées (Property 7 / R3.4).
///
/// ## Offline-first
/// Le Profil_Commerce est une **configuration locale** de l'App_Mobile : il
/// n'existe pas d'entité de synchronisation dédiée côté Backend. L'écriture est
/// donc purement locale (le Stockage_Local reste la source de vérité, R17.1) et
/// ne nécessite aucune entrée File_Sync. Aucune dépendance réseau n'est
/// introduite.
///
/// ## Identité
/// L'appareil ne configure qu'un seul Profil_Commerce actif. Pour rester simple
/// (simplicité radicale) tout en conservant un `id` stable, le profil est
/// persisté sous une clé canonique unique ([defaultProfileId]) ; un `id`
/// explicite peut être fourni si nécessaire.
class ProfileRepository {
  ProfileRepository(this._db);

  final AppDatabase _db;

  /// Clé canonique du Profil_Commerce actif de l'appareil.
  static const String defaultProfileId = 'commerce_profile';

  /// Construit un [CommerceProfile] complet à partir de réponses potentiellement
  /// partielles, en appliquant les valeurs par défaut documentées (R3.4).
  ///
  /// Une question est considérée comme « ignorée » si sa réponse est nulle ou
  /// vide (après trim) : la valeur par défaut documentée correspondante est
  /// alors appliquée. Le profil résultant est toujours complet (champs non
  /// vides), conformément à la Property 7.
  CommerceProfile buildWithDefaults({
    String? id,
    String? businessType,
    String? employeeCountBand,
    Map<String, String> prefs = const <String, String>{},
    DateTime? updatedAt,
  }) {
    return CommerceProfile(
      id: (id != null && id.trim().isNotEmpty) ? id.trim() : defaultProfileId,
      businessType: _orDefault(businessType, ProfileDefaults.businessType),
      employeeCountBand:
          _orDefault(employeeCountBand, ProfileDefaults.employeeCountBand),
      prefs: Map<String, String>.unmodifiable(prefs),
      updatedAt: updatedAt ?? DateTime.now().toUtc(),
    );
  }

  /// Persiste [profile] dans le Stockage_Local (R3.2).
  ///
  /// Les valeurs par défaut documentées sont (ré)appliquées par sécurité afin de
  /// garantir un enregistrement toujours complet, même si l'appelant fournit des
  /// champs vides. L'opération est idempotente (upsert sur la clé primaire).
  Future<void> save(CommerceProfile profile) async {
    final complete = buildWithDefaults(
      id: profile.id,
      businessType: profile.businessType,
      employeeCountBand: profile.employeeCountBand,
      prefs: profile.prefs,
      updatedAt: profile.updatedAt,
    );

    await _db.into(_db.commerceProfile).insertOnConflictUpdate(
          CommerceProfileCompanion.insert(
            id: complete.id,
            businessType: complete.businessType,
            employeeCountBand: complete.employeeCountBand,
            prefsJson: Value(jsonEncode(complete.prefs)),
            updatedAt: complete.updatedAt,
          ),
        );
  }

  /// Relit le Profil_Commerce depuis le Stockage_Local (R3.2).
  ///
  /// Retourne `null` si aucun profil n'a encore été enregistré sous [id].
  Future<CommerceProfile?> load([String id = defaultProfileId]) async {
    final row = await (_db.select(_db.commerceProfile)
          ..where((t) => t.id.equals(id)))
        .getSingleOrNull();
    if (row == null) return null;
    return _fromRow(row);
  }

  /// Applique [value] si renseignée (non vide après trim), sinon [fallback].
  static String _orDefault(String? value, String fallback) {
    if (value == null) return fallback;
    final trimmed = value.trim();
    return trimmed.isEmpty ? fallback : trimmed;
  }

  /// Reconstruit l'entité domain immuable depuis une ligne Drift.
  CommerceProfile _fromRow(CommerceProfileData row) {
    return CommerceProfile(
      id: row.id,
      businessType: row.businessType,
      employeeCountBand: row.employeeCountBand,
      prefs: _decodePrefs(row.prefsJson),
      updatedAt: row.updatedAt,
    );
  }

  /// Décode le JSON des préférences en `Map<String, String>` sûre.
  ///
  /// Tolère un JSON absent/corrompu (retombe sur une map vide) afin de ne jamais
  /// bloquer la relecture du profil.
  static Map<String, String> _decodePrefs(String prefsJson) {
    if (prefsJson.trim().isEmpty) return const <String, String>{};
    try {
      final decoded = jsonDecode(prefsJson);
      if (decoded is Map) {
        return Map<String, String>.unmodifiable(
          decoded.map((key, value) => MapEntry('$key', '$value')),
        );
      }
    } on FormatException {
      // JSON corrompu : on ignore et on retourne une map vide.
    }
    return const <String, String>{};
  }
}
