import 'package:freezed_annotation/freezed_annotation.dart';

part 'commerce_profile.freezed.dart';

/// CommerceProfile — Profil_Commerce immuable issu du Questionnaire_Personnalisation.
///
/// Persisté dans le Stockage_Local (R3.2) et transformé en configuration
/// d'affichage par `ProfileConfigMapper` (R3.3). `prefs` regroupe les réponses
/// du questionnaire et les valeurs par défaut documentées appliquées aux
/// questions facultatives ignorées (R3.4).
@freezed
class CommerceProfile with _$CommerceProfile {
  const factory CommerceProfile({
    required String id,
    required String businessType,
    required String employeeCountBand,
    required DateTime updatedAt,
    @Default(<String, String>{}) Map<String, String> prefs,
  }) = _CommerceProfile;
}
