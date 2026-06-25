// Test de propriété (PBT) — Suite Commerçant Mobile.
//
// **Validates: Requirements 3.3**
//
// Property 6 : Mapping total du Profil_Commerce vers la configuration d'affichage.
// Pour TOUT `CommerceProfile` — y compris des `businessType` / `employeeCountBand`
// vides, inconnus ou arbitraires — `ProfileConfigMapper.map` est une fonction
// totale : elle ne lève jamais d'exception et renvoie toujours une
// `ProfileDisplayConfig` valide et complète (aucun état indéfini).
import 'package:glados/glados.dart';
import 'package:opaysbiz/domain/entities/commerce_profile.dart';
import 'package:opaysbiz/features/profile/domain/profile_config_mapper.dart';

// Échantillons de `businessType` couvrant les cas connus, vides et inconnus.
// (La liste doit être sans doublon pour `any.choose`.)
const _businessSamples = <String>[
  '', '   ',
  'restaurant', 'boulangerie', 'bar', 'traiteur', 'café',
  'commerce de gros', 'distribution', 'import',
  'salon de coiffure', 'réparation', 'conseil', 'presta',
  'boutique textile', 'magasin', 'perles', 'accessoires', 'shop', 'détail',
  'xyz', 'inconnu-123', 'FOOD', 'Wholesale',
];

// Échantillons de `employeeCountBand` couvrant connus, vides et inconnus.
const _bandSamples = <String>[
  '', '  ',
  'solo', 'seul', '1', 'aucun', 'none',
  '2-5', 'petit', 'few', 'quelques',
  '6-20', 'moyen', '10', '15',
  '20+', 'grande', '50', '100',
  'foobar', '999',
];

extension _ProfileAny on Any {
  /// `businessType` : mélange de valeurs connues/vides et de chaînes arbitraires.
  Generator<String> get businessType =>
      either(choose(_businessSamples), letterOrDigits);

  /// `employeeCountBand` : mélange de valeurs connues/vides et arbitraires.
  Generator<String> get employeeBand =>
      either(choose(_bandSamples), letterOrDigits);

  /// `CommerceProfile` arbitraire (id, type, tranche d'effectif, date quelconques).
  Generator<CommerceProfile> get commerceProfile => combine4(
        letterOrDigits,
        businessType,
        employeeBand,
        dateTime,
        (String id, String bt, String band, DateTime updatedAt) =>
            CommerceProfile(
          id: id,
          businessType: bt,
          employeeCountBand: band,
          updatedAt: updatedAt,
        ),
      );
}

void main() {
  const mapper = ProfileConfigMapper();

  // ≥100 itérations exigées par le plan (numRuns = défaut glados, rendu explicite).
  // ignore: avoid_redundant_argument_values
  Glados(any.commerceProfile, ExploreConfig(numRuns: 100)).test(
    'Feature: mobile-merchant-suite, Property 6 — mapping total du Profil_Commerce',
    (profile) {
      // Totalité : le mapping ne lève jamais d'exception.
      final config = mapper.map(profile);

      // Complétude : catégorie et tranche d'effectif sont des valeurs valides.
      expect(BusinessCategory.values, contains(config.category));
      expect(StaffBand.values, contains(config.staffBand));

      // Complétude : la liste de fonctions n'est jamais vide et contient
      // toujours la fonction principale, sans doublon.
      expect(config.features, isNotEmpty);
      expect(config.features, contains(config.primaryFeature));
      expect(config.features.toSet().length, config.features.length);

      // Complétude : le libellé d'accueil n'est jamais vide.
      expect(config.headline.trim(), isNotEmpty);

      // Cohérence interne : les drapeaux reflètent la composition des fonctions.
      expect(config.features.contains(MainFeature.stock), config.showStock);
      expect(
        config.features.contains(MainFeature.employees),
        config.showEmployeeManagement,
      );

      // Déterminisme : remapper le même profil produit une configuration égale.
      expect(mapper.map(profile), config);
    },
  );
}
