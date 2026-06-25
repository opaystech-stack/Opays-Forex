import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, Repository } from 'typeorm';

import { ExpenseEntity } from '../expenses/expense.entity';
import { AiScope, queryStoreIds } from '../rag/ai-scope';
import { SaleEntity } from '../sales/sale.entity';
import {
  AmountRow,
  computeNetMargin,
  MoneyAmount,
} from './domain/profitability';

/** Intervalle temporel fermé `[start, end]` d'un calcul de rentabilité. */
export interface Period {
  start: Date;
  end: Date;
}

/**
 * `ProfitabilityService` — marge nette et bénéfice net consolidé en entiers (design §B2).
 *
 * Étend la logique analytique d'`AnalyticsService` avec les calculs de rentabilité intégrant les
 * Depense (R5.1, R5.2, R9.2, R9.3, R8.4) :
 *  - `netMargin(scope, period)` : Σ Ventes − Σ Dépenses de la **même Boutique_Active** et de la
 *    **même devise** sur la période, en arithmétique entière (jamais de flottant).
 *  - `consolidatedNetProfit(bossId, period)` : agrège toutes les Boutiques du Tenant
 *    `tenant_id == Boss_ID`, par devise, en entiers.
 *
 * Cloisonnement (point de vigilance critique) : toutes les lectures filtrent STRICTEMENT par
 * `tenant_id` (== Boss_ID), via des paramètres liés TypeORM (jamais de concaténation SQL). Aucune
 * ligne d'un autre Tenant ne peut entrer dans une agrégation. La consolidation n'agrège QUE les
 * lignes `tenant_id == Boss_ID` (R9.3) ; les Ventes/Dépenses scopées à la Boutique_Active sont
 * en plus restreintes par `store_id` (R5.1, R8.4).
 */
@Injectable()
export class ProfitabilityService {
  constructor(
    @InjectRepository(SaleEntity)
    private readonly sales: Repository<SaleEntity>,
    @InjectRepository(ExpenseEntity)
    private readonly expenses: Repository<ExpenseEntity>,
  ) {}

  /**
   * Marge nette par devise sur la période, restreinte au Cloisonnement du scope
   * (`tenant_id == scope.tenantId` ET `store_id` dans le périmètre interrogé). Pour une requête
   * non consolidée, le périmètre est exactement la Boutique_Active (R5.1).
   */
  async netMargin(scope: AiScope, period: Period): Promise<MoneyAmount[]> {
    const storeIds = queryStoreIds(scope);
    if (storeIds.length === 0) {
      return [];
    }

    const span = Between(period.start, period.end);

    const sales = await this.sales.find({
      where: {
        tenantId: scope.tenantId,
        storeId: In(storeIds),
        createdAt: span,
      },
    });

    const expenses = await this.expenses.find({
      where: {
        tenantId: scope.tenantId,
        storeId: In(storeIds),
        createdAt: span,
      },
    });

    return computeNetMargin(salesToRows(sales), expensesToRows(expenses));
  }

  /**
   * Bénéfice net consolidé du Patron : Σ Ventes − Σ Dépenses de **toutes** les Boutiques dont
   * `tenant_id == bossId`, par devise, en entiers (R9.2). Le filtre `tenant_id` exclut par
   * construction toute Boutique d'un autre Tenant (R9.3, R8.4) — aucune de ses données n'est
   * retournée.
   */
  async consolidatedNetProfit(
    bossId: string,
    period: Period,
  ): Promise<MoneyAmount[]> {
    const span = Between(period.start, period.end);

    const sales = await this.sales.find({
      where: { tenantId: bossId, createdAt: span },
    });

    const expenses = await this.expenses.find({
      where: { tenantId: bossId, createdAt: span },
    });

    return computeNetMargin(salesToRows(sales), expensesToRows(expenses));
  }
}

/** Projette des Ventes vers des lignes agrégeables (total entier + devise). */
function salesToRows(rows: readonly SaleEntity[]): AmountRow[] {
  return rows.map((s) => ({ currency: s.currency, amountMinor: s.totalMinor }));
}

/** Projette des Depense vers des lignes agrégeables (montant entier + devise). */
function expensesToRows(rows: readonly ExpenseEntity[]): AmountRow[] {
  return rows.map((e) => ({ currency: e.currency, amountMinor: e.amountMinor }));
}
