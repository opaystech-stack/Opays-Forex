import '../../../domain/entities/commerce_profile.dart';

/// Catégorie de commerce normalisée.
///
/// Le mapping depuis le texte libre `CommerceProfile.businessType` est **total** :
/// toute valeur inconnue ou vide retombe sur [BusinessCategory.general].
enum BusinessCategory { retail, food, services, wholesale, general }

/// Tranche d'effectif normalisée.
///
/// Le mapping depuis le texte libre `CommerceProfile.employeeCountBand` est
/// **total** : toute valeur inconnue ou vide retombe sur la valeur par défaut
/// documentée [StaffBand.solo] (R3.4).
enum StaffBand { solo, small, medium, large }

/// Fonctionnalité affichable sur l'écran principal de l'App_Mobile.
enum MainFeature {
  pos,
  stock,
  customers,
  credits,
  invoices,
  orderLinks,
  employees,
  reports,
}

/// Configuration d'affichage de l'écran principal dérivée du Profil_Commerce.
///
/// Objet de domaine pur (aucune dépendance UI/réseau), immuable et **toujours
/// complet** : tous les champs sont non nuls, [features] n'est jamais vide et
/// contient toujours [primaryFeature] (R3.3, Property 6).
class ProfileDisplayConfig {
  const ProfileDisplayConfig({
    required this.category,
    required this.staffBand,
    required this.features,
    required this.primaryFeature,
    required this.showStock,
    required this.showEmployeeManagement,
    required this.headline,
  });

  /// Catégorie de commerce normalisée.
  final BusinessCategory category;

  /// Tranche d'effectif normalisée.
  final StaffBand staffBand;

  /// Fonctions affichées sur l'écran principal, dans l'ordre d'affichage.
  /// Liste non vide contenant toujours [primaryFeature].
  final List<MainFeature> features;

  /// Fonction mise en avant (action principale). Toujours présente dans [features].
  final MainFeature primaryFeature;

  /// Indique si le module Stock est exposé pour ce profil.
  final bool showStock;

  /// Indique si la gestion des employés est mise en avant pour ce profil.
  final bool showEmployeeManagement;

  /// Libellé d'accueil en français adapté à la catégorie de commerce.
  final String headline;

  @override
  bool operator ==(Object other) =>
      other is ProfileDisplayConfig &&
      other.category == category &&
      other.staffBand == staffBand &&
      other.primaryFeature == primaryFeature &&
      other.showStock == showStock &&
      other.showEmployeeManagement == showEmployeeManagement &&
      other.headline == headline &&
      _listEquals(other.features, features);

  @override
  int get hashCode => Object.hash(
        category,
        staffBand,
        primaryFeature,
        showStock,
        showEmployeeManagement,
        headline,
        Object.hashAll(features),
      );

  static bool _listEquals(List<MainFeature> a, List<MainFeature> b) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }
}

/// Transforme un [CommerceProfile] en [ProfileDisplayConfig] (R3.3).
///
/// **Fonction totale** : pour tout profil — y compris des valeurs `businessType`
/// / `employeeCountBand` vides, inconnues ou arbitraires — le mapper produit une
/// configuration valide et complète, sans null ni exception (Property 6).
class ProfileConfigMapper {
  const ProfileConfigMapper();

  /// Produit la configuration d'affichage pour [profile].
  ProfileDisplayConfig map(CommerceProfile profile) {
    final category = _categoryOf(profile.businessType);
    final staffBand = _staffBandOf(profile.employeeCountBand);

    // Le Stock est masqué pour les commerces de pur service (R3.3).
    final showStock = category != BusinessCategory.services;

    // La gestion des employés est mise en avant dès qu'il y a plus d'un employé.
    final showEmployeeManagement = staffBand != StaffBand.solo;

    final features = _featuresFor(
      showStock: showStock,
      showEmployeeManagement: showEmployeeManagement,
    );

    return ProfileDisplayConfig(
      category: category,
      staffBand: staffBand,
      features: features,
      primaryFeature: MainFeature.pos,
      showStock: showStock,
      showEmployeeManagement: showEmployeeManagement,
      headline: _headlineFor(category),
    );
  }

  /// Liste ordonnée et non vide des fonctions, contenant toujours [MainFeature.pos].
  List<MainFeature> _featuresFor({
    required bool showStock,
    required bool showEmployeeManagement,
  }) {
    return <MainFeature>[
      MainFeature.pos,
      if (showStock) MainFeature.stock,
      MainFeature.customers,
      MainFeature.credits,
      MainFeature.invoices,
      MainFeature.orderLinks,
      if (showEmployeeManagement) MainFeature.employees,
      MainFeature.reports,
    ];
  }

  /// Normalise le type de commerce (texte libre) vers une [BusinessCategory].
  /// Total : toute valeur non reconnue retombe sur [BusinessCategory.general].
  BusinessCategory _categoryOf(String businessType) {
    final v = businessType.trim().toLowerCase();
    if (v.isEmpty) return BusinessCategory.general;

    bool has(List<String> needles) => needles.any(v.contains);

    if (has(['restau', 'food', 'aliment', 'boulang', 'pâtiss', 'patiss', 'bar',
        'cafe', 'café', 'traiteur',])) {
      return BusinessCategory.food;
    }
    if (has(['gros', 'wholesale', 'distrib', 'import'])) {
      return BusinessCategory.wholesale;
    }
    if (has(['service', 'salon', 'coiff', 'répar', 'repar', 'presta',
        'conseil',])) {
      return BusinessCategory.services;
    }
    if (has(['boutique', 'magasin', 'détail', 'detail', 'retail', 'textile',
        'vêtement', 'vetement', 'perle', 'accessoire', 'shop',])) {
      return BusinessCategory.retail;
    }
    return BusinessCategory.general;
  }

  /// Normalise la tranche d'effectif (texte libre) vers un [StaffBand].
  /// Total : toute valeur non reconnue retombe sur [StaffBand.solo] (défaut R3.4).
  StaffBand _staffBandOf(String band) {
    final v = band.trim().toLowerCase();
    if (v.isEmpty) return StaffBand.solo;

    bool has(List<String> needles) => needles.any(v.contains);

    if (has(['large', 'grande', '20+', '21', '50', '100', '>20', '> 20'])) {
      return StaffBand.large;
    }
    if (has(['medium', 'moyen', '6-20', '6 à 20', '6 a 20', '10', '15'])) {
      return StaffBand.medium;
    }
    if (has(['small', 'petit', '2-5', '2 à 5', '2 a 5', 'few', 'quelques'])) {
      return StaffBand.small;
    }
    if (has(['solo', 'seul', 'aucun', 'none', '0', '1'])) {
      return StaffBand.solo;
    }
    return StaffBand.solo;
  }

  /// Libellé d'accueil français adapté à la catégorie. Jamais vide.
  String _headlineFor(BusinessCategory category) {
    switch (category) {
      case BusinessCategory.retail:
        return 'Votre boutique';
      case BusinessCategory.food:
        return 'Votre commerce alimentaire';
      case BusinessCategory.services:
        return 'Vos services';
      case BusinessCategory.wholesale:
        return 'Votre activité de gros';
      case BusinessCategory.general:
        return 'Votre commerce';
    }
  }
}
