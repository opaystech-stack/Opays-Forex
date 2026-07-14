// Gestion des fiches employés (couche Data) — création/modification par le Role_Patron.
//
// Feature: mobile-expo-rewrite — Phase C (socle offline-first), tâche 10.4.
// Requirements:
//   - 8.6 : WHERE Role_Patron, permettre la création et la modification des fiches employés.
//   - 8.7 : WHERE Role_Patron, permettre l'attribution d'un rôle par magasin parmi les 7 rôles.
//   - 8.8 : IF un champ obligatoire est omis, rejeter la création, conserver les données saisies,
//           afficher un message FR identifiant le champ manquant.
//
// Le service délègue :
//   - l'AUTORISATION (Role_Patron) au moteur RBAC via `RbacGuard` (fonction `manage_employees`,
//     accordée uniquement à `owner` et `super_admin` == Role_Patron). Tout refus est journalisé
//     en audit `denied_rbac` par la garde, sans aucune mutation (Req. 8.4) ;
//   - la VALIDATION des champs à la fonction de domaine pure `validateEmployeeInput` (Req. 8.8) ;
//   - la PERSISTANCE isolée par tenant/magasin au dépôt générique `BaseRepository` (Req. 7.1).
//
// Aucune écriture n'est effectuée tant que l'autorisation ET la validation ne sont pas toutes deux
// satisfaites : un refus (forbidden) ou un rejet (validation) laisse l'état inchangé.

import {
  validateEmployeeInput,
  type Employee,
  type EmployeeDraft,
  type EmployeeField,
} from '../domain/employee';
import { type Role } from '../domain/rbac';
import type { RbacGuard } from './rbac-guard';
import type { SqlBindValue, SqlRow } from './local-database';
import type {
  IdFactory,
  Repository,
  RepositoryDefinition,
  TenantContext,
} from './repository';

/**
 * Fiche employé telle que persistée : forme métier (`Employee`) + double contexte
 * d'isolation (`tenant_id` ET `store_id`) exigé par le dépôt générique.
 */
export interface StoredEmployee extends Employee {
  readonly tenantId: string;
  readonly storeId: string;
}

/** Nom de la table des fiches employés (cohérent avec `schema.ts` / migration `0003_employee`). */
export const EMPLOYEE_TABLE = 'employee';

/**
 * Définition de dépôt pour `StoredEmployee`. `rolesByStore` (Record<storeId, Role>) est
 * sérialisé en JSON dans la colonne `roles_by_store` (round-trip paramétré, jamais de
 * concaténation — Req. 3.7).
 */
export const EMPLOYEE_DEF: RepositoryDefinition<StoredEmployee> = {
  tableName: EMPLOYEE_TABLE,
  idOf: (e) => e.id,
  toRow: (e): Readonly<Record<string, SqlBindValue>> => ({
    id: e.id,
    name: e.name,
    roles_by_store: JSON.stringify(e.rolesByStore),
    tenant_id: e.tenantId,
    store_id: e.storeId,
  }),
  fromRow: (row: SqlRow): StoredEmployee => ({
    id: String(row['id']),
    name: String(row['name']),
    rolesByStore: parseRolesByStore(row['roles_by_store']),
    tenantId: String(row['tenant_id']),
    storeId: String(row['store_id']),
  }),
};

/** Désérialise `roles_by_store` (JSON) en `Record<string, Role>` (valeurs déjà validées à l'écriture). */
function parseRolesByStore(value: SqlBindValue | undefined): Readonly<Record<string, Role>> {
  if (typeof value !== 'string' || value.length === 0) {
    return {};
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    if (parsed != null && typeof parsed === 'object') {
      return parsed as Record<string, Role>;
    }
  } catch (error) {
    // Donnée corrompue : on journalise l'anomalie puis on renvoie une attribution vide
    // plutôt que de propager une erreur.
    console.warn('Attributions de rôles (roles_by_store) illisibles : JSON corrompu.', error);
  }
  return {};
}

/** Résultat d'une création/modification de fiche employé. */
export type EmployeeMutationResult =
  | { readonly ok: true; readonly employee: StoredEmployee }
  | { readonly ok: false; readonly reason: 'forbidden'; readonly message: string }
  | {
      readonly ok: false;
      readonly reason: 'validation';
      readonly field: EmployeeField;
      readonly message: string;
    }
  | { readonly ok: false; readonly reason: 'not_found'; readonly message: string };

/** Message FR affiché lorsque l'utilisateur n'a pas le Role_Patron (Req. 8.6). */
export const NOT_PATRON_MESSAGE =
  "Seul le Propriétaire peut créer ou modifier une fiche employé.";

/** Message FR affiché lorsqu'une fiche à modifier est introuvable dans le contexte actif. */
export const EMPLOYEE_NOT_FOUND_MESSAGE =
  "Aucune fiche employé correspondante n'a été trouvée pour ce magasin.";

/** Identifiant aléatoire par défaut (UUID si disponible, repli horodatage + aléa). */
const defaultIdFactory: IdFactory = () => {
  const maybeCrypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (maybeCrypto?.randomUUID) {
    return maybeCrypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

/** Options de construction du service de gestion des employés. */
export interface EmployeeServiceOptions {
  /** Dépôt isolé multi-tenant des fiches employés. */
  readonly repository: Repository<StoredEmployee>;
  /** Garde RBAC : autorise `manage_employees` (== Role_Patron) et journalise les refus. */
  readonly guard: RbacGuard;
  /** Fabrique d'identifiants (injectable pour des tests déterministes). */
  readonly idFactory?: IdFactory;
}

/**
 * Service de gestion des fiches employés.
 *
 * Réservé au **Role_Patron** : chaque opération vérifie d'abord l'autorisation
 * `manage_employees` via la garde RBAC (refus journalisé, aucune mutation), puis valide
 * la saisie (champ fautif nommé en FR), puis seulement persiste.
 */
export class EmployeeService {
  private readonly repository: Repository<StoredEmployee>;
  private readonly guard: RbacGuard;
  private readonly idFactory: IdFactory;

  constructor(options: EmployeeServiceOptions) {
    this.repository = options.repository;
    this.guard = options.guard;
    this.idFactory = options.idFactory ?? defaultIdFactory;
  }

  /**
   * Crée une fiche employé (Req. 8.6, 8.7, 8.8).
   *
   * @param ctx        Contexte d'isolation actif (tenant + magasin).
   * @param actorRoles Rôles de l'utilisateur courant pour le magasin actif (garde Role_Patron).
   * @param draft      Saisie brute de la fiche.
   * @returns `ok: true` avec la fiche persistée ; sinon `forbidden` (pas Role_Patron) ou
   *          `validation` (champ fautif nommé). En cas de refus/rejet, **aucune écriture**.
   */
  async createEmployee(
    ctx: TenantContext,
    actorRoles: readonly Role[],
    draft: EmployeeDraft,
  ): Promise<EmployeeMutationResult> {
    if (!(await this.guard.isAllowed(ctx, actorRoles, 'manage_employees'))) {
      return { ok: false, reason: 'forbidden', message: NOT_PATRON_MESSAGE };
    }

    const validation = validateEmployeeInput(draft);
    if (!validation.valid) {
      // Rejet : données conservées par l'appelant, champ nommé (Req. 8.8). Aucune écriture.
      return { ok: false, reason: 'validation', field: validation.field, message: validation.message };
    }

    const employee: StoredEmployee = {
      id: typeof draft.id === 'string' && draft.id.length > 0 ? draft.id : this.idFactory(),
      name: validation.value.name,
      rolesByStore: validation.value.rolesByStore,
      tenantId: ctx.tenantId,
      storeId: ctx.storeId,
    };

    await this.repository.save(ctx, employee);
    return { ok: true, employee };
  }

  /**
   * Modifie une fiche employé existante (Req. 8.6, 8.7, 8.8).
   *
   * La fiche doit exister dans le contexte actif ; sinon `not_found` sans mutation. La saisie
   * est revalidée intégralement (même règles que la création).
   */
  async updateEmployee(
    ctx: TenantContext,
    actorRoles: readonly Role[],
    id: string,
    draft: EmployeeDraft,
  ): Promise<EmployeeMutationResult> {
    if (!(await this.guard.isAllowed(ctx, actorRoles, 'manage_employees'))) {
      return { ok: false, reason: 'forbidden', message: NOT_PATRON_MESSAGE };
    }

    const existing = await this.repository.findById(ctx, id);
    if (existing === null) {
      return { ok: false, reason: 'not_found', message: EMPLOYEE_NOT_FOUND_MESSAGE };
    }

    const validation = validateEmployeeInput(draft);
    if (!validation.valid) {
      return { ok: false, reason: 'validation', field: validation.field, message: validation.message };
    }

    const employee: StoredEmployee = {
      id: existing.id,
      name: validation.value.name,
      rolesByStore: validation.value.rolesByStore,
      tenantId: ctx.tenantId,
      storeId: ctx.storeId,
    };

    await this.repository.save(ctx, employee);
    return { ok: true, employee };
  }

  /** Liste les fiches employés du contexte actif (isolation tenant + magasin). */
  async listEmployees(ctx: TenantContext): Promise<StoredEmployee[]> {
    return this.repository.findAll(ctx);
  }
}
