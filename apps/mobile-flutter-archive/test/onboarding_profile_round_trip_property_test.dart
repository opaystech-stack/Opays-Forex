// Test de propriété (PBT) — Couche Intelligence (RAG, OCR, multi-boutiques).
//
// **Validates: Requirements 12.5**
//
// Feature: intelligent-stock-rag-ocr, Property 21: Round-trip du profil
// d'onboarding en stockage local.
// Pour TOUT profil d'entreprise valide saisi au questionnaire, l'enregistrer
// dans le Stockage_Local puis le relire produit un profil égal à l'original, et
// crée exactement une entrée File_Sync.
//
// Cible sous test : `OnboardingProfileRepository` (couche `data` de la feature
// `intelligence`) sur une base Drift **en mémoire** jouant le rôle de
// Stockage_Local — aucune dépendance réseau, aucun uploader RAG injecté (la
// transmission RAG est best-effort et hors périmètre de cette propriété).
// Bibliothèque PBT : `glados` (≥ 100 itérations via `ExploreConfig`).
//
// ## Note sur les `DateTime` et Drift
// Drift persiste les colonnes `dateTime()` sous forme d'horodatage Unix en
// **secondes** (mode par défaut). Les générateurs produisent donc des instants
// alignés sur la seconde, et l'égalité du profil compare l'horodatage par
// instant (`isAtSameMomentAs`, intégré à `OnboardingProfile ==`).
import 'package:drift/native.dart';
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/features/intelligence/data/onboarding_profile_repository.dart';
import 'package:opaysbiz/features/intelligence/domain/onboarding_profile.dart';

// Borne supérieure (exclue) des secondes Unix générées : ~ 1970 → 2100.
const int _maxEpochSeconds = 4102444800;

extension _OnboardingProfileAny on Any {
  /// Jeton non vide et sans espace (lettres/chiffres) : conservé tel quel par
  /// le repository (aucune normalisation destructrice, aucun id par défaut
  /// substitué puisque l'id est non vide).
  Generator<String> get token => nonEmptyLetterOrDigits;

  /// Préférences arbitraires `Map<String, String>` — clés non vides, valeurs
  /// éventuellement vides ; sérialisées/désérialisées en JSON sans perte.
  Generator<Map<String, String>> get prefs =>
      map(nonEmptyLetterOrDigits, letterOrDigits);

  /// Chemin de logo facultatif : `null` (aucun logo joint, R12.4) ou jeton.
  Generator<String?> get optionalLogoPath => combine2(
        this.bool,
        token,
        (bool present, String path) => present ? path : null,
      );

  /// Références de `Document_Entreprise` joints : liste bornée de jetons non
  /// vides (le schéma filtre de toute façon les chaînes vides).
  Generator<List<String>> get documentRefs =>
      listWithLengthInRange(0, 6, token);

  /// Instant UTC aligné sur la seconde, compatible avec la précision Drift.
  Generator<DateTime> get secondAlignedUtc =>
      intInRange(0, _maxEpochSeconds).map(
        (int seconds) =>
            DateTime.fromMillisecondsSinceEpoch(seconds * 1000, isUtc: true),
      );

  /// Profil d'onboarding valide et complet.
  Generator<OnboardingProfile> get onboardingProfile => combine7(
        token,
        token,
        token,
        prefs,
        optionalLogoPath,
        documentRefs,
        secondAlignedUtc,
        (
          String id,
          String businessType,
          String employeeCountBand,
          Map<String, String> prefs,
          String? logoPath,
          List<String> documentRefs,
          DateTime updatedAt,
        ) =>
            OnboardingProfile(
          id: id,
          businessType: businessType,
          employeeCountBand: employeeCountBand,
          prefs: prefs,
          logoPath: logoPath,
          documentRefs: documentRefs,
          updatedAt: updatedAt,
        ),
      );
}

void main() {
  // ≥100 itérations exigées par le plan (numRuns rendu explicite).
  // ignore: avoid_redundant_argument_values
  Glados(any.onboardingProfile, ExploreConfig(numRuns: 100)).test(
    'Feature: intelligent-stock-rag-ocr, Property 21 — '
    "round-trip du profil d'onboarding en Stockage_Local + une entrée File_Sync "
    '(R12.5)',
    (OnboardingProfile profile) async {
      // Stockage_Local isolé par itération pour éviter toute contamination.
      final db = AppDatabase(NativeDatabase.memory());
      final repo = OnboardingProfileRepository(db);
      try {
        // save() retourne le profil normalisé effectivement persisté.
        final saved = await repo.save(profile);
        final loaded = await repo.load(saved.id);

        // 1) Round-trip : relire produit un profil égal à l'enregistré.
        expect(loaded, isNotNull);
        expect(loaded, equals(saved));

        // 2) Exactement une entrée File_Sync est créée pour ce profil.
        final pending = await db.select(db.pendingSync).get();
        expect(pending, hasLength(1));
        expect(pending.single.entity, 'commerce_profile');
        expect(pending.single.recordId, saved.id);
      } finally {
        await db.close();
      }
    },
  );
}
