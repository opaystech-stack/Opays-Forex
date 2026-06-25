import 'package:glados/glados.dart';
import 'package:opaysbiz/core/auth/rbac_gate.dart';

/// Oracle d'autorisation **indépendant** de la matrice interne de [RbacGate].
///
/// Il est déclaré ici en repartant de la sémantique des rôles décrite par les
/// exigences (R7.5, R18.3) plutôt qu'en réutilisant `RbacGate.isAllowed`. Le
/// test devient ainsi un véritable oracle : toute divergence accidentelle entre
/// la matrice de production et la sémantique attendue est détectée, au lieu
/// d'une tautologie « le code est égal à lui-même ».
final Map<MerchantRole, Set<AppFeature>> _expectedAuthorizations = {
  // Propriétaire : accès complet.
  MerchantRole.proprietaire: AppFeature.values.toSet(),
  // Gestionnaire : opérationnel complet sans l'administration
  // (employés, abonnement, boutiques, assurance).
  MerchantRole.gestionnaire: {
    AppFeature.pointOfSale,
    AppFeature.voiceSale,
    AppFeature.invoicing,
    AppFeature.orderLinks,
    AppFeature.customers,
    AppFeature.credits,
    AppFeature.stock,
    AppFeature.financialReports,
  },
  // Caissier : caisse, vente vocale, facturation, clients.
  MerchantRole.caissier: {
    AppFeature.pointOfSale,
    AppFeature.voiceSale,
    AppFeature.invoicing,
    AppFeature.customers,
  },
  // Magasinier : stock uniquement.
  MerchantRole.magasinier: {
    AppFeature.stock,
  },
  // Comptable : financier (facturation, clients, crédits, rapports).
  MerchantRole.comptable: {
    AppFeature.invoicing,
    AppFeature.customers,
    AppFeature.credits,
    AppFeature.financialReports,
  },
  // Commercial : relation client / ventes.
  MerchantRole.commercial: {
    AppFeature.pointOfSale,
    AppFeature.voiceSale,
    AppFeature.invoicing,
    AppFeature.orderLinks,
    AppFeature.customers,
  },
  // Super Admin (équipe plateforme) : oversight administratif, jamais le
  // financier sensible des tenants.
  MerchantRole.superAdmin: {
    AppFeature.storeManagement,
    AppFeature.subscriptionManagement,
  },
};

bool _roleAuthorizes(MerchantRole role, AppFeature feature) =>
    _expectedAuthorizations[role]?.contains(feature) ?? false;

extension _RbacAny on Any {
  /// Un Role RBAC arbitraire parmi les 7 rôles.
  Generator<MerchantRole> get merchantRole => choose(MerchantRole.values);

  /// Une fonction de l'App_Mobile arbitraire soumise au contrôle RBAC.
  Generator<AppFeature> get appFeature => choose(AppFeature.values);
}

void main() {
  // Feature: mobile-merchant-suite, Property 12
  //
  // Property 12 — Visibilité des fonctions selon le rôle (RBAC).
  // Pour tout couple (Role, fonction), l'App_Mobile rend la fonction visible et
  // active si et seulement si le Role autorise cette fonction ; sinon elle est
  // masquée ou désactivée.
  //
  // Validates: Requirements 7.5, 18.3
  Glados2<MerchantRole, AppFeature>(
    any.merchantRole,
    any.appFeature,
    // ignore: avoid_redundant_argument_values
    ExploreConfig(numRuns: 100),
  ).test('Feature: mobile-merchant-suite, Property 12', (role, feature) {
    final authorized = _roleAuthorizes(role, feature);
    final visibility = RbacGate.evaluate(role, feature);

    // Cœur de la propriété : visibilité == le-Role-autorise-la-fonction.
    expect(
      visibility.visible,
      authorized,
      reason: 'Visibilité de $feature pour ${role.wireName} doit valoir '
          '$authorized',
    );

    // La fonction est active ssi elle est visible (visible ET active ensemble).
    expect(visibility.enabled, authorized);
    expect(visibility.allowed, authorized);

    // Sinon : masquée OU désactivée (les deux verdicts sont le complément).
    expect(visibility.shouldHide, !authorized);
    expect(visibility.shouldDisable, !authorized);

    // Cohérence des helpers statiques avec l'oracle et entre eux.
    expect(RbacGate.isAllowed(role, feature), authorized);
    expect(RbacGate.isDenied(role, feature), !authorized);
    expect(RbacGate.isAllowedOrDenied(role, feature), authorized);

    // Une session sans Role résolu n'autorise jamais aucune fonction sensible.
    expect(RbacGate.isAllowedOrDenied(null, feature), isFalse);
  });
}
