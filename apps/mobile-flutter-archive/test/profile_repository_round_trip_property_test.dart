// Test de propriété (PBT) — Suite Commerçant Mobile.
//
// **Validates: Requirements 3.2**
//
// Property 5 : Round-trip du Profil_Commerce en stockage local.
// Pour TOUT `CommerceProfile` valide, l'enregistrer dans le Stockage_Local
// (`ProfileRepository.save`) puis le relire (`ProfileRepository.load`) produit
// un profil égal à l'original.
//
// Cible sous test : `ProfileRepository` (couche `data`) sur une base Drift en
// mémoire jouant le rôle de Stockage_Local. Bibliothèque PBT : `glados`
// (≥ 100 itérations via `ExploreConfig`).
//
// ## Note sur les `DateTime` et Drift
// Drift persiste les colonnes `dateTime()` sous forme d'horodatage Unix en
// **secondes** (mode par défaut) et les relit en fuseau local. Deux `DateTime`
// représentant le même instant mais de fuseaux différents ne sont pas `==`.
// Les générateurs produisent donc des instants alignés sur la seconde (aucune
// composante sous la seconde à perdre) et la comparaison de l'horodatage
// s'effectue par instant via `isAtSameMomentAs` — même choix que le test
// unitaire de la tâche 3.1.
import 'package:drift/native.dart';
import 'package:glados/glados.dart';
// La table Drift `CommerceProfile` entrerait en collision avec l'entité domain
// du même nom ; on masque le nom de la table côté import.
import 'package:opaysbiz/core/db/app_database.dart' hide CommerceProfile;
import 'package:opaysbiz/domain/entities/commerce_profile.dart';
import 'package:opaysbiz/features/profile/data/profile_repository.dart';

// Borne supérieure (exclue) des secondes Unix générées : ~ 1970 → 2100.
const int _maxEpochSeconds = 4102444800;

extension _ProfileRoundTripAny on Any {
  /// Jeton non vide et sans espace (lettres/chiffres) : `ProfileRepository`
  /// applique un `trim` aux champs, donc un jeton sans espace est conservé tel
  /// quel par `save` (aucune valeur par défaut substituée).
  Generator<String> get token => nonEmptyLetterOrDigits;

  /// Préférences arbitraires `Map<String, String>` (clés non vides, valeurs
  /// éventuellement vides) — sérialisées/désérialisées en JSON sans perte.
  Generator<Map<String, String>> get prefs =>
      map(nonEmptyLetterOrDigits, letterOrDigits);

  /// Instant UTC aligné sur la seconde, compatible avec la précision de
  /// stockage Drift (horodatage Unix en secondes).
  Generator<DateTime> get secondAlignedUtc =>
      intInRange(0, _maxEpochSeconds).map(
        (seconds) =>
            DateTime.fromMillisecondsSinceEpoch(seconds * 1000, isUtc: true),
      );

  /// `CommerceProfile` valide et complet (champs non vides, instant aligné).
  Generator<CommerceProfile> get roundTripProfile => combine5(
        token,
        token,
        token,
        prefs,
        secondAlignedUtc,
        (
          String id,
          String businessType,
          String employeeCountBand,
          Map<String, String> prefs,
          DateTime updatedAt,
        ) =>
            CommerceProfile(
          id: id,
          businessType: businessType,
          employeeCountBand: employeeCountBand,
          prefs: prefs,
          updatedAt: updatedAt,
        ),
      );
}

void main() {
  // ≥100 itérations exigées par le plan (numRuns = défaut glados, rendu explicite).
  // ignore: avoid_redundant_argument_values
  Glados(any.roundTripProfile, ExploreConfig(numRuns: 100)).test(
    'Feature: mobile-merchant-suite, Property 5 — '
    'round-trip du Profil_Commerce en Stockage_Local (R3.2)',
    (profile) async {
      // Stockage_Local isolé par itération pour éviter toute contamination
      // entre exécutions.
      final db = AppDatabase(NativeDatabase.memory());
      final repo = ProfileRepository(db);
      try {
        await repo.save(profile);
        final loaded = await repo.load(profile.id);

        expect(loaded, isNotNull);
        expect(loaded!.id, profile.id);
        expect(loaded.businessType, profile.businessType);
        expect(loaded.employeeCountBand, profile.employeeCountBand);
        expect(loaded.prefs, profile.prefs);
        // Égalité d'instant (cf. note Drift/DateTime ci-dessus).
        expect(loaded.updatedAt.isAtSameMomentAs(profile.updatedAt), isTrue);
      } finally {
        await db.close();
      }
    },
  );
}
