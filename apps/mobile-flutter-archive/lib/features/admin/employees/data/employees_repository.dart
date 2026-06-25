import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/auth/rbac_gate.dart';
import '../../../../core/data/tenant_scope.dart';
import '../../../../core/network/api_client.dart';
import '../../../../core/providers.dart';

/// Employé d'un Tenant, tel qu'exposé par le Backend (`/employees`).
///
/// Modèle immuable de la couche `data`. Le concept métier de **Role** (modèle
/// RBAC à 7 rôles) est porté côté Backend par le champ libre `position` : on
/// l'expose ici sous deux formes complémentaires —
/// - [role] : le [MerchantRole] résolu depuis `position` (`null` si la valeur
///   n'appartient pas au modèle RBAC, ex. intitulé de poste libre) ;
/// - [position] : la valeur brute renvoyée par le Backend, conservée telle
///   quelle pour l'affichage et le diagnostic.
class Employee {
  const Employee({
    required this.id,
    required this.name,
    required this.position,
    this.role,
    this.tenantId,
    this.phone,
    this.storeId,
    this.active = true,
  });

  /// Construit un [Employee] depuis le JSON du Backend.
  factory Employee.fromJson(Map<String, dynamic> json) {
    final position = (json['position'] as String?)?.trim() ?? '';
    return Employee(
      id: json['id'] as String? ?? '',
      name: (json['name'] as String?)?.trim() ?? '',
      position: position,
      role: MerchantRole.fromWireName(position),
      tenantId: json['tenantId'] as String?,
      phone: json['phone'] as String?,
      storeId: json['storeId'] as String?,
      active: json['active'] as bool? ?? true,
    );
  }

  /// Identifiant stable de l'employé.
  final String id;

  /// Nom affichable de l'employé.
  final String name;

  /// Intitulé brut côté Backend (porte le Role RBAC sérialisé, cf. [role]).
  final String position;

  /// Role RBAC résolu (`null` si [position] n'est pas un Role connu).
  final MerchantRole? role;

  /// Tenant de rattachement (utilisé pour la garde d'isolation multi-tenant).
  final String? tenantId;

  /// Numéro de téléphone, optionnel.
  final String? phone;

  /// Boutique d'affectation, optionnelle (`null` = non affecté).
  final String? storeId;

  /// Employé actif (désactivé = quitté/suspendu).
  final bool active;
}

/// EmployeesRepository — gestion des employés et de leurs rôles (couche `data`).
///
/// ## Rôle
/// Câble l'App_Mobile sur le module Employés du Backend NestJS :
/// - [list] : `GET /employees` (R7.1) ;
/// - [create] : `POST /employees` (R7.2) ;
/// - [updateRole] : `PATCH /employees/:id` (R7.3).
///
/// ## Mapping Role ↔ Backend
/// Le Backend ne possède pas de champ `role` dédié : le Role RBAC est transporté
/// via le champ `position`. Le repository sérialise donc le [MerchantRole] vers
/// `position` ([MerchantRole.wireName]) en écriture, et le résout depuis
/// `position` en lecture ([Employee.role]).
///
/// ## Isolation multi-tenant (R7.6, OWASP A01)
/// Le Backend restreint déjà chaque appel au Tenant authentifié grâce au JWT
/// injecté automatiquement par [ApiClient]. En complément (défense en
/// profondeur), [list] filtre les résultats sur le `tenantId` de la session :
/// aucun employé d'un autre Tenant n'est jamais retourné, même si le Backend en
/// laissait fuiter. Ce filtrage client ne remplace pas l'autorisation serveur,
/// il la double.
///
/// ## Réseau
/// La gestion des employés est une fonction d'administration orientée en ligne :
/// contrairement aux ventes/stock/crédits, elle n'enfile pas d'écriture
/// offline-first et propage les erreurs réseau à l'appelant pour affichage.
class EmployeesRepository {
  EmployeesRepository(this._api);

  final ApiClient _api;

  /// Rôles assignables à un employé par le Propriétaire (R7.2).
  static const Set<MerchantRole> assignableRoles = {
    MerchantRole.caissier,
    MerchantRole.gestionnaire,
  };

  /// Liste les employés du Tenant authentifié — `GET /employees` (R7.1).
  ///
  /// Restreint le résultat aux employés du [tenantId] de la session (R7.6) :
  /// les enregistrements portant un `tenantId` différent sont écartés. Un
  /// [tenantId] vide renvoie une liste vide (aucune session → aucune donnée).
  Future<List<Employee>> list({required String tenantId}) async {
    final scope = TenantScope.tenantOnly(tenantId);
    if (!scope.hasTenant) return const <Employee>[];

    final res = await _api.dio.get<List<dynamic>>('/employees');
    final employees = (res.data ?? const [])
        .cast<Map<String, dynamic>>()
        .map(Employee.fromJson);

    // Garde d'isolation déléguée au [TenantScope] partagé : on conserve
    // uniquement les employés du Tenant courant ; ceux sans `tenantId` explicite
    // sont laissés au scope serveur (`allowUnattributed`).
    return scope.retainByTenant(
      employees,
      (e) => e.tenantId,
      allowUnattributed: true,
    );
  }

  /// Crée un employé avec le [role] demandé — `POST /employees` (R7.2).
  ///
  /// [role] doit appartenir à [assignableRoles] ({ Caissier, Gestionnaire }) ;
  /// toute autre valeur lève une [ArgumentError]. Le Role est transmis via le
  /// champ `position`. [name] est obligatoire côté Backend.
  Future<Employee> create(
    MerchantRole role, {
    required String name,
    String? phone,
    String? storeId,
  }) async {
    if (!assignableRoles.contains(role)) {
      throw ArgumentError.value(
        role,
        'role',
        'Role non assignable à un employé : ${role.label}',
      );
    }
    final trimmedName = name.trim();
    if (trimmedName.isEmpty) {
      throw ArgumentError.value(name, 'name', "Le nom de l'employé est obligatoire");
    }

    final payload = <String, dynamic>{
      'name': trimmedName,
      'position': role.wireName,
      if (phone != null && phone.trim().isNotEmpty) 'phone': phone.trim(),
      if (storeId != null && storeId.isNotEmpty) 'storeId': storeId,
    };

    final res = await _api.dio.post<Map<String, dynamic>>(
      '/employees',
      data: payload,
    );
    return Employee.fromJson(res.data ?? const {});
  }

  /// Modifie le Role d'un employé — `PATCH /employees/:id` (R7.3).
  ///
  /// [role] doit appartenir à [assignableRoles] ; toute autre valeur lève une
  /// [ArgumentError]. Le nouveau Role est transmis via le champ `position`.
  Future<Employee> updateRole(String id, MerchantRole role) async {
    if (id.isEmpty) {
      throw ArgumentError.value(id, 'id', "L'identifiant de l'employé est requis");
    }
    if (!assignableRoles.contains(role)) {
      throw ArgumentError.value(
        role,
        'role',
        'Role non assignable à un employé : ${role.label}',
      );
    }

    final res = await _api.dio.patch<Map<String, dynamic>>(
      '/employees/$id',
      data: <String, dynamic>{'position': role.wireName},
    );
    return Employee.fromJson(res.data ?? const {});
  }
}

/// Provider du `EmployeesRepository`, adossé au client HTTP partagé (JWT injecté).
final employeesRepositoryProvider = Provider<EmployeesRepository>(
  (ref) => EmployeesRepository(ref.watch(apiClientProvider)),
);

/// Liste réactive des employés du Tenant authentifié — `GET /employees` (R7.1),
/// restreinte au Tenant courant (R7.6).
final employeesListProvider = FutureProvider<List<Employee>>((ref) {
  final repo = ref.watch(employeesRepositoryProvider);
  final tenantId = ref.watch(currentTenantIdProvider);
  return repo.list(tenantId: tenantId);
});
