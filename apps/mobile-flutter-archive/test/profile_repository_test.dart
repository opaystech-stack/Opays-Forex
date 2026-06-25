import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
// La table Drift `CommerceProfile` entrerait en collision avec l'entité domain
// du même nom ; on masque le nom de la table côté import.
import 'package:opaysbiz/core/db/app_database.dart' hide CommerceProfile;
import 'package:opaysbiz/domain/entities/commerce_profile.dart';
import 'package:opaysbiz/features/profile/data/profile_repository.dart';

/// Tests unitaires du `ProfileRepository` (R3.2 round-trip, R3.4 valeurs par
/// défaut). Utilise une base Drift en mémoire comme Stockage_Local.
void main() {
  late AppDatabase db;
  late ProfileRepository repo;

  setUp(() {
    db = AppDatabase(NativeDatabase.memory());
    repo = ProfileRepository(db);
  });

  tearDown(() async {
    await db.close();
  });

  group('ProfileRepository.load (état initial)', () {
    test("retourne null quand aucun profil n'est enregistré", () async {
      expect(await repo.load(), isNull);
    });
  });

  group('ProfileRepository round-trip (R3.2)', () {
    test("save puis load restitue un profil égal à l'original", () async {
      final profile = CommerceProfile(
        id: 'commerce_profile',
        businessType: 'textile',
        employeeCountBand: 'small',
        prefs: const {'theme': 'compact', 'lang': 'fr'},
        updatedAt: DateTime.utc(2024, 1, 15, 10, 30),
      );

      await repo.save(profile);
      final loaded = await repo.load();

      expect(loaded, isNotNull);
      expect(loaded!.id, profile.id);
      expect(loaded.businessType, 'textile');
      expect(loaded.employeeCountBand, 'small');
      expect(loaded.prefs, profile.prefs);
      expect(loaded.updatedAt.isAtSameMomentAs(profile.updatedAt), isTrue);
    });

    test('save est idempotent (upsert sur la clé primaire)', () async {
      final first = repo.buildWithDefaults(
        businessType: 'textile',
        employeeCountBand: 'small',
        updatedAt: DateTime.utc(2024, 1, 10),
      );
      await repo.save(first);

      final updated = repo.buildWithDefaults(
        businessType: 'perles',
        employeeCountBand: 'medium',
        updatedAt: DateTime.utc(2024, 2, 10),
      );
      await repo.save(updated);

      final loaded = await repo.load();
      expect(loaded!.businessType, 'perles');
      expect(loaded.employeeCountBand, 'medium');

      // Un seul profil persisté sous la clé canonique.
      final all = await db.select(db.commerceProfile).get();
      expect(all, hasLength(1));
    });
  });

  group('ProfileRepository valeurs par défaut documentées (R3.4)', () {
    test('questions facultatives ignorées (null) → valeurs par défaut', () {
      final profile = repo.buildWithDefaults();

      expect(profile.id, ProfileRepository.defaultProfileId);
      expect(profile.businessType, ProfileDefaults.businessType);
      expect(profile.employeeCountBand, ProfileDefaults.employeeCountBand);
    });

    test('réponses vides (whitespace) → valeurs par défaut', () {
      final profile = repo.buildWithDefaults(
        businessType: '   ',
        employeeCountBand: '',
      );

      expect(profile.businessType, ProfileDefaults.businessType);
      expect(profile.employeeCountBand, ProfileDefaults.employeeCountBand);
    });

    test('save complète les champs vides avec les valeurs par défaut', () async {
      final partial = CommerceProfile(
        id: '',
        businessType: '',
        employeeCountBand: '',
        updatedAt: DateTime.utc(2024, 3, 10),
      );

      await repo.save(partial);
      final loaded = await repo.load();

      expect(loaded, isNotNull);
      expect(loaded!.id, ProfileRepository.defaultProfileId);
      expect(loaded.businessType, ProfileDefaults.businessType);
      expect(loaded.employeeCountBand, ProfileDefaults.employeeCountBand);
    });

    test('réponses renseignées sont conservées (trim appliqué)', () {
      final profile = repo.buildWithDefaults(
        businessType: '  textile  ',
        employeeCountBand: ' small ',
      );

      expect(profile.businessType, 'textile');
      expect(profile.employeeCountBand, 'small');
    });
  });
}
