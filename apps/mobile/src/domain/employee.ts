/**
 * Fiches employés — modèle de domaine pur et validation (sans I/O).
 *
 * Le **Role_Patron** (Propriétaire + Super Admin — glossaire) crée et modifie les
 * fiches employés (Req. 8.6) et attribue à chaque employé **un rôle par magasin**
 * parmi les 7 rôles RBAC (Req. 8.7 — `Employee.rolesByStore`, design.md § Data
 * Models). Ce module ne contient **aucun** effet de bord : il valide une saisie de
 * création/modification et nomme, le cas échéant, le **champ fautif en français**
 * (Req. 8.8). La garde d'autorisation (Role_Patron) et la persistance sont assurées
 * par la couche Data (`data/employee-service.ts`).
 *
 * Property 21 (design.md) : *Pour toute saisie de création d'employé, la création
 * aboutit si et seulement si tous les champs obligatoires sont présents ; sinon elle
 * est rejetée, les données saisies conservées, et un message en français nomme le
 * champ manquant.*
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 8.6, 8.7, 8.8
 */

import { isRole, ROLES, type Role } from './rbac';

/**
 * Fiche employé persistée (design.md § Data Models). Porte le double contexte
 * d'isolation (`tenant_id` ET `store_id`) via {@link TenantScoped} côté Data ; ici
 * on n'expose que la forme métier pure. `rolesByStore` associe un identifiant de
 * magasin à **exactement un** rôle RBAC (Req. 8.7).
 */
export interface Employee {
  readonly id: string;
  readonly name: string;
  /** Un rôle par magasin (id de magasin -> rôle RBAC). */
  readonly rolesByStore: Readonly<Record<string, Role>>;
}

/**
 * Saisie brute d'une création/modification de fiche employé (avant validation).
 * Tous les champs sont optionnels/non typés : la validation est responsable de
 * détecter les champs manquants ou invalides et de les nommer (Req. 8.8).
 */
export interface EmployeeDraft {
  readonly id?: string | null;
  readonly name?: string | null;
  /** Attribution rôle par magasin (la valeur peut être un rôle invalide à ce stade). */
  readonly rolesByStore?: Readonly<Record<string, unknown>> | null;
}

/** Champs obligatoires d'une fiche employé pouvant être signalés fautifs (Req. 8.8). */
export type EmployeeField = 'nom' | 'rolesByStore';

/** Longueur maximale du nom d'un employé (cohérente avec les fiches clients). */
export const EMPLOYEE_NAME_MAX_LENGTH = 100;

/** Saisie validée et normalisée, prête à être persistée par la couche Data. */
export interface ValidatedEmployeeInput {
  readonly name: string;
  readonly rolesByStore: Readonly<Record<string, Role>>;
}

/** Résultat de validation d'une saisie de fiche employé (Property 21). */
export type EmployeeValidation =
  | { readonly valid: true; readonly value: ValidatedEmployeeInput }
  | {
      readonly valid: false;
      /** Champ fautif signalé à l'utilisateur. */
      readonly field: EmployeeField;
      /** Message en français nommant le champ fautif (Req. 8.8). */
      readonly message: string;
    };

/** Message FR : le nom est obligatoire (Req. 8.8). */
export const MISSING_NAME_MESSAGE =
  "Le champ « nom » est obligatoire pour créer un employé.";

/** Message FR : nom trop long. */
export const NAME_TOO_LONG_MESSAGE =
  `Le champ « nom » ne doit pas dépasser ${EMPLOYEE_NAME_MAX_LENGTH} caractères.`;

/** Message FR : au moins un rôle par magasin est obligatoire (Req. 8.7, 8.8). */
export const MISSING_ROLES_MESSAGE =
  "Le champ « rôle par magasin » est obligatoire : attribuez au moins un rôle à l'employé.";

/** Message FR : identifiant de magasin vide dans l'attribution de rôle. */
export const EMPTY_STORE_ID_MESSAGE =
  "Le champ « rôle par magasin » est invalide : un identifiant de magasin est vide.";

/** Message FR : rôle attribué hors des 7 rôles reconnus, pour un magasin donné (Req. 8.7). */
export function invalidRoleMessage(storeId: string, role: unknown): string {
  const shown = typeof role === 'string' && role.length > 0 ? `« ${role} »` : 'la valeur fournie';
  return (
    `Le champ « rôle par magasin » est invalide pour le magasin « ${storeId} » : ` +
    `${shown} ne fait pas partie des 7 rôles reconnus (${ROLES.join(', ')}).`
  );
}

/**
 * Valide une saisie de création/modification de fiche employé (Property 21).
 *
 * Règles (refus = rejet sans persistance, données conservées par l'appelant) :
 *  1. **`nom`** obligatoire et non vide (après trim), ≤ {@link EMPLOYEE_NAME_MAX_LENGTH} (Req. 8.8).
 *  2. **`rolesByStore`** obligatoire : au moins une attribution (Req. 8.7, 8.8).
 *  3. Chaque attribution doit cibler un identifiant de magasin non vide et **un rôle
 *     parmi les 7 rôles RBAC** ; tout rôle hors ensemble est rejeté en nommant le
 *     magasin concerné (Req. 8.7).
 *
 * Fonction **pure** : aucune écriture, applicable hors ligne.
 *
 * @returns `{ valid: true, value }` avec la saisie normalisée si et seulement si tous
 * les champs obligatoires sont présents et valides ; sinon `{ valid: false, field,
 * message }` nommant le premier champ fautif en français.
 */
export function validateEmployeeInput(draft: EmployeeDraft): EmployeeValidation {
  // (1) Nom obligatoire, non vide, borné.
  const name = typeof draft.name === 'string' ? draft.name.trim() : '';
  if (name.length === 0) {
    return { valid: false, field: 'nom', message: MISSING_NAME_MESSAGE };
  }
  if (name.length > EMPLOYEE_NAME_MAX_LENGTH) {
    return { valid: false, field: 'nom', message: NAME_TOO_LONG_MESSAGE };
  }

  // (2) Au moins une attribution rôle/magasin.
  const raw = draft.rolesByStore;
  if (raw == null || typeof raw !== 'object' || Object.keys(raw).length === 0) {
    return { valid: false, field: 'rolesByStore', message: MISSING_ROLES_MESSAGE };
  }

  // (3) Chaque attribution : magasin non vide + rôle parmi les 7 rôles reconnus.
  const rolesByStore: Record<string, Role> = {};
  for (const [storeId, role] of Object.entries(raw)) {
    if (storeId.trim().length === 0) {
      return { valid: false, field: 'rolesByStore', message: EMPTY_STORE_ID_MESSAGE };
    }
    if (!isRole(role)) {
      return {
        valid: false,
        field: 'rolesByStore',
        message: invalidRoleMessage(storeId, role),
      };
    }
    rolesByStore[storeId] = role;
  }

  return { valid: true, value: { name, rolesByStore } };
}
