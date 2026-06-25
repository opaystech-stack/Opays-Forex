import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/auth/rbac_gate.dart';
import '../../../../core/providers.dart';

/// Visibilité RBAC de la **gestion des employés** (couche `application`).
///
/// Câble le Role effectif de la session ([currentRoleProvider]) sur la règle de
/// visibilité pure [RbacGate] pour la fonction [AppFeature.employeeManagement].
///
/// Règle (R7.5, R18.3, Property 12) : la gestion des employés est visible et
/// active **si et seulement si** le Role courant est Propriétaire ; pour tout
/// autre Role — ou en l'absence de Role résolu (`null`) — elle est masquée
/// (la couche présentation retire alors la section, cf. `EmployeeManagementGate`).
///
/// Cette barrière UI **complète** mais ne remplace jamais l'autorisation
/// serveur (OWASP A01) : le Backend reste seul juge des écritures `/employees`.
final employeeManagementVisibilityProvider =
    Provider<FeatureVisibility>((ref) {
  final role = ref.watch(currentRoleProvider);
  if (role == null) {
    // Aucune session/Role résolu → fonction masquée par défaut (sécurité).
    return const FeatureVisibility(
      role: MerchantRole.caissier,
      feature: AppFeature.employeeManagement,
      allowed: false,
    );
  }
  return RbacGate.evaluate(role, AppFeature.employeeManagement);
});

/// `true` ssi le Role courant autorise la gestion des employés (Propriétaire).
///
/// Raccourci de lecture pour les écrans qui n'ont besoin que du booléen
/// d'autorisation (R7.5).
final canManageEmployeesProvider = Provider<bool>((ref) {
  return ref.watch(employeeManagementVisibilityProvider).allowed;
});
