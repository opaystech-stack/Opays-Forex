import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThan, Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';

import { AiScope, queryStoreIds, toAuditSnapshot } from '../rag/ai-scope';
import { AuditLogService } from '../rag/audit-log.service';
import type { AuditLogEntity } from '../rag/entities/audit-log.entity';
import { isExpenseCategory, type ExpenseCategory, EXPENSE_CURRENCIES } from './domain/expense-category';
import { ExpenseEntity } from './expense.entity';

/** Borne supérieure inclusive du montant d'une Depense (unités mineures, R1.2/1.8). */
export const MAX_EXPENSE_AMOUNT_MINOR = 999_999_999_999;
/** Longueur maximale de la description d'une Depense (R1.1). */
export const MAX_EXPENSE_DESCRIPTION_LENGTH = 280;

export type SyncStatus = 'applied' | 'skipped' | 'rejected';

export interface ExpenseSyncResult {
  id: string;
  entity: 'expense';
  status: SyncStatus;
  reason?: string;
}

export interface ExpenseView {
  id: string;
  tenantId: string;
  storeId: string;
  amountMinor: number;
  currency: string;
  category: ExpenseCategory;
  description: string | null;
  createdAt: string;
}

/**
 * `ExpensesService` — réception des Depense via `/sync/push` et lecture cloisonnée (design §B1).
 *
 * Réception (R1.3, R1.4) : insertion idempotente par `id` (conserver une seule fois) ; le
 * `tenant_id` provient TOUJOURS du token de sync (jamais du corps client) et le `store_id` est
 * celui de la Boutique_Active fournie par l'App_Mobile. Les montants restent des entiers d'unités
 * mineures. Toute Depense invalide est rejetée sans interrompre le lot de synchronisation.
 *
 * Lecture (R1.6) : restreinte par l'`AiScope` résolu par le `CloisonnementGuard`
 * — `tenant_id == scope.tenantId` ET `store_id` dans le périmètre interrogé. Les filtres sont
 * toujours des paramètres liés (TypeORM), jamais de concaténation SQL.
 */
@Injectable()
export class ExpensesService {
  constructor(
    @InjectRepository(ExpenseEntity)
    private readonly expenses: Repository<ExpenseEntity>,
    private readonly audit: AuditLogService,
  ) {}

  private toView(e: ExpenseEntity): ExpenseView {
    return {
      id: e.id,
      tenantId: e.tenantId,
      storeId: e.storeId,
      amountMinor: e.amountMinor,
      currency: e.currency,
      category: e.category,
      description: e.description ?? null,
      createdAt: e.createdAt.toISOString(),
    };
  }

  /**
   * Applique une Depense reçue d'un lot `/sync/push`. Idempotent : un `id` déjà présent est
   * ignoré (`skipped`). Le `tenantId` est imposé par le token, jamais lu dans le corps client.
   */
  async applyFromSync(
    tenantId: string,
    change: { id: string; data: Record<string, any> },
  ): Promise<ExpenseSyncResult> {
    const existing = await this.expenses.findOne({
      where: { id: change.id, tenantId },
    });
    if (existing) {
      return { id: change.id, entity: 'expense', status: 'skipped' };
    }

    const d = change.data ?? {};

    const storeId = typeof d.storeId === 'string' ? d.storeId : '';
    if (!storeId) {
      return reject(change.id, 'Depense sans Boutique_Active (store_id requis)');
    }

    const amountMinor = d.amountMinor;
    if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
      return reject(change.id, 'Montant invalide: entier strictement positif requis');
    }
    if (amountMinor > MAX_EXPENSE_AMOUNT_MINOR) {
      return reject(
        change.id,
        `Montant supérieur au maximum autorisé (${MAX_EXPENSE_AMOUNT_MINOR})`,
      );
    }

    const currency = d.currency;
    if (!(EXPENSE_CURRENCIES as readonly string[]).includes(currency)) {
      return reject(
        change.id,
        `Devise non autorisée: ${String(currency)} (USD ou CDF attendue)`,
      );
    }

    if (!isExpenseCategory(d.category)) {
      return reject(change.id, `Categorie_Depense non autorisée: ${String(d.category)}`);
    }

    const description = normalizeDescription(d.description);

    await this.expenses.save(
      this.expenses.create({
        id: change.id,
        tenantId,
        storeId,
        amountMinor,
        currency,
        category: d.category,
        description,
        ...(d.createdAt ? { createdAt: new Date(d.createdAt) } : {}),
      }),
    );

    return { id: change.id, entity: 'expense', status: 'applied' };
  }

  /**
   * Lecture cloisonnée des Depense (R1.6). Filtre `tenant_id == scope.tenantId` ET `store_id` dans
   * le périmètre interrogé (Boutique_Active, ou toutes les Boutiques autorisées si consolidé).
   */
  async list(scope: AiScope): Promise<ExpenseView[]> {
    const storeIds = queryStoreIds(scope);
    if (storeIds.length === 0) {
      return [];
    }
    const rows = await this.expenses.find({
      where: { tenantId: scope.tenantId, storeId: In(storeIds) },
      order: { createdAt: 'DESC' },
    });
    return rows.map((e) => this.toView(e));
  }

  /**
   * Journalise la validation d'une Depense par le Comptable dans le Journal_Audit immuable
   * (R8.3, design §B4). Enregistre « qui, quoi, quand » : `actorId` (Comptable authentifié),
   * `targetId = expenseId` et l'horodatage serveur (assigné par l'`AuditLogService`).
   *
   * Cloisonnement fail-closed : la Depense doit appartenir au périmètre interrogé
   * (`tenant_id == scope.tenantId` ET `store_id` dans le périmètre). Une Depense hors périmètre
   * ou inexistante lève `NotFoundException` — aucune entrée d'audit n'est consignée.
   *
   * @returns l'entrée d'audit persistée (action `EXPENSE_VALIDATED`).
   */
  async validate(
    scope: AiScope,
    actorId: string,
    expenseId: string,
  ): Promise<AuditLogEntity> {
    const storeIds = queryStoreIds(scope);
    const expense =
      storeIds.length === 0
        ? null
        : await this.expenses.findOne({
            where: {
              id: expenseId,
              tenantId: scope.tenantId,
              storeId: In(storeIds),
            },
          });

    if (!expense) {
      throw new NotFoundException('Depense introuvable dans le périmètre autorisé');
    }

    return this.audit.append({
      tenantId: scope.tenantId,
      actorId,
      action: 'EXPENSE_VALIDATED',
      targetId: expense.id,
      scope: toAuditSnapshot(scope),
    });
  }

  /** Crée une Depense saisie depuis le bureau (desktop). storeId fourni explicitement. */
  async createDesktop(
    scope: AiScope,
    actorId: string,
    input: {
      storeId: string;
      amountMinor: number;
      currency: string;
      category: ExpenseCategory;
      description?: string | null;
    },
  ): Promise<ExpenseView> {
    const storeIds = queryStoreIds(scope);
    if (storeIds.length > 0 && !storeIds.includes(input.storeId)) {
      throw new NotFoundException('Boutique hors périmètre autorisé');
    }
    await this.expenses.save(
      this.expenses.create({
        id: randomUUID(),
        tenantId: scope.tenantId,
        storeId: input.storeId,
        amountMinor: input.amountMinor,
        currency: input.currency,
        category: input.category,
        description: normalizeDescription(input.description),
      }),
    );
    await this.audit.append({
      tenantId: scope.tenantId,
      actorId,
      action: 'EXPENSE_CREATED',
      targetId: undefined,
      scope: toAuditSnapshot(scope),
    });
    return this.list(scope).then((rows) => rows[0]);
  }
  async pull(tenantId: string, since: Date): Promise<ExpenseEntity[]> {
    return this.expenses.find({
      where: { tenantId, createdAt: MoreThan(since) },
      order: { createdAt: 'ASC' },
    });
  }
}

function reject(id: string, reason: string): ExpenseSyncResult {
  return { id, entity: 'expense', status: 'rejected', reason };
}

/** Tronque/normalise la description à 280 caractères ; valeur absente → null. */
function normalizeDescription(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.slice(0, MAX_EXPENSE_DESCRIPTION_LENGTH);
  return trimmed.length > 0 ? trimmed : null;
}
