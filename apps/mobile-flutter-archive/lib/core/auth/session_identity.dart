/// Identité de session résolue depuis le jeton d'accès — couche `core/auth`.
///
/// Porte le **Tenant authentifié** et le **Role RBAC effectif** de la session
/// courante, extraits des revendications du JWT (`tenantId`, `role`). Cette
/// identité est la source unique consommée par :
/// - `currentTenantIdProvider` (isolation multi-tenant en lecture locale) ;
/// - `currentRoleProvider` (visibilité RBAC de l'UI, `RbacGate`).
///
/// Lire ces revendications côté client n'accorde aucun privilège : l'autorisation
/// effective est toujours imposée par le Backend (OWASP A01). Aucun secret n'est
/// journalisé ni exposé (steering sécurité).
library;

import 'package:flutter/foundation.dart' show immutable;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'jwt_claims.dart';
import 'rbac_gate.dart';

/// Identité immuable de la session : Tenant + Role effectif.
@immutable
class SessionIdentity {
  const SessionIdentity({this.tenantId = '', this.role});

  /// Construit l'identité à partir des revendications d'un jeton d'accès JWT.
  ///
  /// Tolérant : un jeton absent/illisible produit l'identité [empty] (le Role
  /// reste `null`, donc aucune fonction sensible n'est autorisée).
  factory SessionIdentity.fromAccessToken(String? token) {
    final claims = decodeJwtClaims(token);
    if (claims == null) return empty;
    final tenantId = (claims['tenantId'] as String?)?.trim() ?? '';
    final role = MerchantRole.fromWireName(claims['role'] as String?);
    return SessionIdentity(tenantId: tenantId, role: role);
  }

  /// Identité vide (aucune session résolue) : aucun Tenant, aucun Role autorisé.
  static const SessionIdentity empty = SessionIdentity();

  /// Identifiant du Tenant authentifié (chaîne vide si aucune session).
  final String tenantId;

  /// Role RBAC effectif (`null` si aucune session/Role résolu).
  final MerchantRole? role;

  @override
  bool operator ==(Object other) =>
      other is SessionIdentity &&
      other.tenantId == tenantId &&
      other.role == role;

  @override
  int get hashCode => Object.hash(tenantId, role);

  @override
  String toString() =>
      'SessionIdentity(tenantId: $tenantId, role: ${role?.wireName})';
}

/// Identité de session courante, alimentée par le `SessionController` à la
/// reprise de session, à la connexion et à l'inscription, et réinitialisée à la
/// déconnexion. Vaut [SessionIdentity.empty] tant qu'aucune session n'est
/// résolue (et dans les tests qui ne la surchargent pas).
final sessionIdentityProvider = StateProvider<SessionIdentity>(
  (ref) => SessionIdentity.empty,
);
