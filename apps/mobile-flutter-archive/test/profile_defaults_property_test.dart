// Test de propriété (PBT) — Suite Commerçant Mobile.
//
// **Validates: Requirements 3.4**
//
// Property 7 : Valeurs par défaut documentées pour les questions facultatives.
// Pour TOUT questionnaire où des questions facultatives sont ignorées (réponse
// nulle, vide ou composée uniquement d'espaces), le `CommerceProfile` produit
// par `ProfileRepository.buildWithDefaults` contient les valeurs par défaut
// documentées (`businessType` → `general`, `employeeCountBand` → `solo`) pour
// ces questions, et reste complet (champs non vides). À l'inverse, toute réponse
// effectivement fournie est préservée (après trim).
//
// Cible sous test : `ProfileRepository.buildWithDefaults` (couche data, logique
// pure : aucune écriture réseau ni base nécessaire au calcul des défauts).
// Bibliothèque PBT : `glados` (≥ 100 itérations via `ExploreConfig`).
import 'package:drift/native.dart' show NativeDatabase;
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/features/profile/data/profile_repository.dart';

// Réponses "ignorées" : null, chaîne vide ou composée uniquement d'espaces.
// Après trim, toutes ces valeurs sont vides → la valeur par défaut s'applique.
const _blankAnswers = <String?>[
  null, '', ' ', '   ', '\t', '\n', ' \t ', '  \n  ',
];

// Cœurs de réponses "fournies" (non vides après trim).
const _providedCores = <String>[
  'restaurant', 'general', 'boutique', 'solo', '2-5', 'café', 'magasin',
  'grossiste', '20+', 'xyz-123',
];

// Marges d'espaces possibles autour d'une réponse fournie (testent le trim).
const _paddings = <String>['', ' ', '  ', '\t', ' \t '];

extension _Property7Any on Any {
  /// Réponse "ignorée" (null/vide/espaces) à une question facultative.
  Generator<String?> get blankAnswer => choose<String?>(_blankAnswers);

  /// Réponse "fournie" non vide, éventuellement entourée d'espaces.
  Generator<String?> get providedAnswer => combine2(
        choose(_providedCores),
        choose(_paddings),
        (String core, String pad) => '$pad$core$pad',
      );

  /// Réponse arbitraire : mélange de réponses ignorées et fournies.
  Generator<String?> get optionalAnswer => either(blankAnswer, providedAnswer);
}

/// Valeur attendue pour un champ : la réponse fournie (trimmée) si elle est non
/// vide, sinon la valeur par défaut documentée. Reflète la sémantique « ignorée
/// = null/vide après trim » de la Property 7.
String _expected(String? answer, String fallback) {
  if (answer == null) return fallback;
  final trimmed = answer.trim();
  return trimmed.isEmpty ? fallback : trimmed;
}

void main() {
  // `buildWithDefaults` n'effectue aucun accès réseau/base ; une base en mémoire
  // suffit à instancier le repository (cohérent avec les autres tests).
  final repo = ProfileRepository(AppDatabase(NativeDatabase.memory()));

  Glados2<String?, String?>(
    any.optionalAnswer,
    any.optionalAnswer,
    ExploreConfig(numRuns: 200),
  ).test(
    'Feature: mobile-merchant-suite, Property 7 — valeurs par défaut documentées '
    'pour les questions facultatives ignorées (R3.4)',
    (String? businessType, String? employeeCountBand) {
      final profile = repo.buildWithDefaults(
        businessType: businessType,
        employeeCountBand: employeeCountBand,
      );

      // Défaut appliqué SSI la réponse est ignorée (null/vide après trim) ;
      // sinon la réponse fournie est préservée (trimmée).
      expect(
        profile.businessType,
        _expected(businessType, ProfileDefaults.businessType),
      );
      expect(
        profile.employeeCountBand,
        _expected(employeeCountBand, ProfileDefaults.employeeCountBand),
      );

      // Cohérence des bornes : une réponse ignorée donne exactement le défaut
      // documenté ; une réponse fournie ne force jamais le défaut indûment.
      final btTrimmed = (businessType ?? '').trim();
      if (btTrimmed.isEmpty) {
        expect(profile.businessType, ProfileDefaults.businessType);
      } else {
        expect(profile.businessType, btTrimmed);
      }
      final bandTrimmed = (employeeCountBand ?? '').trim();
      if (bandTrimmed.isEmpty) {
        expect(profile.employeeCountBand, ProfileDefaults.employeeCountBand);
      } else {
        expect(profile.employeeCountBand, bandTrimmed);
      }

      // Complétude : le profil reste complet, aucun champ vide.
      expect(profile.id.trim(), isNotEmpty);
      expect(profile.businessType.trim(), isNotEmpty);
      expect(profile.employeeCountBand.trim(), isNotEmpty);

      // La valeur par défaut documentée est bien celle annoncée par la spec.
      expect(ProfileDefaults.businessType, 'general');
      expect(ProfileDefaults.employeeCountBand, 'solo');
    },
  );
}
