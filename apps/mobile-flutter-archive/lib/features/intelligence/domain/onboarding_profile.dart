/// OnboardingProfile — profil d'entreprise documentaire issu du questionnaire
/// d'onboarding (R12).
///
/// ## Rôle
/// Agrège, en un modèle immuable unique, les informations d'entreprise saisies
/// au premier enregistrement (`businessType`, `employeeCountBand`, `prefs`) et
/// les **pièces documentaires facultatives** propres à la couche intelligence :
/// le chemin local du logo ([logoPath], R12.2) et les références des
/// `Document_Entreprise` joints ([documentRefs], R12.2/R12.3).
///
/// Il étend le `Profil_Commerce` de la suite commerçant (`CommerceProfile`,
/// `mobile-merchant-suite`) **sans le modifier** : la persistance réutilise la
/// table Drift `CommerceProfile` déjà étendue (colonnes `logoPath` +
/// `documentRefsJson`). Ce modèle est délibérément une classe immuable simple
/// (sans génération de code) afin de rester découplé du cycle Freezed partagé.
///
/// ## Invariants
/// - [documentRefs] ne contient que des références **non vides** (aligné sur le
///   `DocumentRefsConverter` du Stockage_Local, qui filtre les chaînes vides) ;
/// - [logoPath] est `null` lorsque aucun logo n'est joint (R12.4) ;
/// - [prefs] est une `Map<String, String>` (réponses du questionnaire) ;
/// - [updatedAt] est conservé en UTC.
class OnboardingProfile {
  OnboardingProfile({
    required this.id,
    required this.businessType,
    required this.employeeCountBand,
    required this.updatedAt,
    this.logoPath,
    Map<String, String> prefs = const <String, String>{},
    List<String> documentRefs = const <String>[],
  })  : prefs = Map<String, String>.unmodifiable(prefs),
        documentRefs = List<String>.unmodifiable(
          documentRefs.where((ref) => ref.isNotEmpty),
        );

  /// Identifiant stable du profil (clé primaire locale + clé de synchronisation).
  final String id;

  /// Type de commerce déclaré au questionnaire.
  final String businessType;

  /// Tranche d'effectif déclarée au questionnaire.
  final String employeeCountBand;

  /// Réponses libres du questionnaire (clé → valeur).
  final Map<String, String> prefs;

  /// Chemin local du logo, `null` si aucun logo n'est joint (R12.2, R12.4).
  final String? logoPath;

  /// Références des `Document_Entreprise` joints (R12.2, R12.3) — non vides.
  final List<String> documentRefs;

  /// Horodatage UTC de dernière mise à jour.
  final DateTime updatedAt;

  OnboardingProfile copyWith({
    String? id,
    String? businessType,
    String? employeeCountBand,
    DateTime? updatedAt,
    String? logoPath,
    bool clearLogoPath = false,
    Map<String, String>? prefs,
    List<String>? documentRefs,
  }) {
    return OnboardingProfile(
      id: id ?? this.id,
      businessType: businessType ?? this.businessType,
      employeeCountBand: employeeCountBand ?? this.employeeCountBand,
      updatedAt: updatedAt ?? this.updatedAt,
      logoPath: clearLogoPath ? null : (logoPath ?? this.logoPath),
      prefs: prefs ?? this.prefs,
      documentRefs: documentRefs ?? this.documentRefs,
    );
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    return other is OnboardingProfile &&
        other.id == id &&
        other.businessType == businessType &&
        other.employeeCountBand == employeeCountBand &&
        other.logoPath == logoPath &&
        other.updatedAt.isAtSameMomentAs(updatedAt) &&
        _mapEquals(other.prefs, prefs) &&
        _listEquals(other.documentRefs, documentRefs);
  }

  @override
  int get hashCode => Object.hash(
        id,
        businessType,
        employeeCountBand,
        logoPath,
        updatedAt.toUtc().millisecondsSinceEpoch,
        Object.hashAllUnordered(
          prefs.entries.map((e) => Object.hash(e.key, e.value)),
        ),
        Object.hashAll(documentRefs),
      );

  @override
  String toString() => 'OnboardingProfile(id: $id, businessType: $businessType, '
      'employeeCountBand: $employeeCountBand, logoPath: $logoPath, '
      'documentRefs: $documentRefs, prefs: $prefs, updatedAt: $updatedAt)';

  /// Égalité de deux `Map<String, String>` (mêmes clés et mêmes valeurs).
  static bool _mapEquals(Map<String, String> a, Map<String, String> b) {
    if (identical(a, b)) return true;
    if (a.length != b.length) return false;
    for (final entry in a.entries) {
      if (!b.containsKey(entry.key) || b[entry.key] != entry.value) {
        return false;
      }
    }
    return true;
  }

  /// Égalité ordonnée de deux `List<String>`.
  static bool _listEquals(List<String> a, List<String> b) {
    if (identical(a, b)) return true;
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }
}
