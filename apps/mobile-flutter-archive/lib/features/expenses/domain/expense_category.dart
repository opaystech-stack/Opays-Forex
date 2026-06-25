/// ExpenseCategory — Categorie_Depense d'une `Depense`.
///
/// Ensemble **fermé** des catégories de dépense supportées par le
/// Module_Depenses (Requirements 1.9, 4.2) :
/// { transport, loyer, électricité, salaires, achat marchandise, divers }.
///
/// Les catégories personnalisées par le commerçant sont **hors périmètre MVP**
/// (cf. design — section Périmètre). Toute valeur hors de cet ensemble est
/// rejetée par l'`ExpenseValidator` (Requirement 1.9).
enum ExpenseCategory {
  /// Frais de transport.
  transport,

  /// Loyer du local commercial.
  loyer,

  /// Électricité (et énergie assimilée).
  electricite,

  /// Salaires et rémunérations.
  salaires,

  /// Achat de marchandise (réapprovisionnement).
  achatMarchandise,

  /// Catégorie par défaut / non classée.
  divers,
}

/// Libellé canonique stocké en base et échangé avec le Backend.
///
/// Stable et indépendant de la locale d'affichage : il sert d'identifiant de
/// persistance (Stockage_Local / File_Sync), pas de texte d'interface.
String expenseCategoryCode(ExpenseCategory category) {
  switch (category) {
    case ExpenseCategory.transport:
      return 'transport';
    case ExpenseCategory.loyer:
      return 'loyer';
    case ExpenseCategory.electricite:
      return 'electricite';
    case ExpenseCategory.salaires:
      return 'salaires';
    case ExpenseCategory.achatMarchandise:
      return 'achat_marchandise';
    case ExpenseCategory.divers:
      return 'divers';
  }
}

/// Reconstruit une [ExpenseCategory] depuis son [expenseCategoryCode].
///
/// Lève [ArgumentError] si le code ne correspond à aucune catégorie connue,
/// garantissant qu'aucune valeur hors ensemble n'entre dans le domaine.
ExpenseCategory expenseCategoryFromCode(String code) {
  switch (code) {
    case 'transport':
      return ExpenseCategory.transport;
    case 'loyer':
      return ExpenseCategory.loyer;
    case 'electricite':
      return ExpenseCategory.electricite;
    case 'salaires':
      return ExpenseCategory.salaires;
    case 'achat_marchandise':
      return ExpenseCategory.achatMarchandise;
    case 'divers':
      return ExpenseCategory.divers;
    default:
      throw ArgumentError('Catégorie de dépense non supportée: $code');
  }
}
