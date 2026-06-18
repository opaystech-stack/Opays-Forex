import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { AI_PROVIDER, AiProvider, CreditScoreResult } from '../ai/ai-provider';
import { TenantEntity } from '../auth/tenant.entity';
import { CreditEntity } from '../credits/credit.entity';
import { SaleEntity } from '../sales/sale.entity';
import { CreateLoanApplicationDto } from './dto/credit-scoring.dto';
import { LoanApplicationEntity, LoanApplicationStatus } from './loan-application.entity';

const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

export interface TenantCreditFeatures {
  monthlySalesMinor: number[];
  returnsRate: number;
  stockoutRate: number;
  creditRepaymentRate: number;
  monthsActive: number;
  currency: string;
}

@Injectable()
export class CreditScoringService {
  constructor(
    @InjectRepository(LoanApplicationEntity)
    private readonly applications: Repository<LoanApplicationEntity>,
    @InjectRepository(SaleEntity)
    private readonly sales: Repository<SaleEntity>,
    @InjectRepository(CreditEntity)
    private readonly credits: Repository<CreditEntity>,
    @InjectRepository(TenantEntity)
    private readonly tenants: Repository<TenantEntity>,
    @Inject(AI_PROVIDER) private readonly ai: AiProvider,
  ) {}

  /**
   * Dérive les features de scoring à partir de l'historique CLOISONNÉ du tenant :
   * - ventes mensuelles (SaleEntity, regroupées par mois calendaire) ;
   * - taux de remboursement crédit (CreditEntity) ;
   * - ancienneté du compte (TenantEntity) / nombre de mois d'activité.
   *
   * Les taux retours/rupture ne sont pas encore tracés au MVP → 0 (documenté, neutre).
   */
  async deriveFeatures(tenantId: string): Promise<TenantCreditFeatures> {
    const sales = await this.sales.find({
      where: { tenantId },
      order: { createdAt: 'ASC' },
    });

    const byMonth = new Map<string, number>();
    let currency = 'USD';
    for (const sale of sales) {
      const d = new Date(sale.createdAt);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      byMonth.set(key, (byMonth.get(key) ?? 0) + sale.totalMinor);
      currency = sale.currency ?? currency;
    }
    const monthlySalesMinor =
      byMonth.size > 0 ? [...byMonth.keys()].sort().map((k) => byMonth.get(k)!) : [0];

    const creditRows = await this.credits.find({ where: { tenantId } });
    const totalPrincipal = creditRows.reduce((s, c) => s + c.principalMinor, 0);
    const totalPaid = creditRows.reduce((s, c) => s + c.paidMinor, 0);
    const creditRepaymentRate =
      totalPrincipal > 0 ? Math.max(0, Math.min(1, totalPaid / totalPrincipal)) : 1;

    const tenant = await this.tenants.findOne({ where: { id: tenantId } });
    const accountAgeMonths = tenant
      ? Math.floor((Date.now() - new Date(tenant.createdAt).getTime()) / MONTH_MS)
      : 0;
    const monthsActive = Math.max(accountAgeMonths, byMonth.size);

    return {
      monthlySalesMinor,
      returnsRate: 0,
      stockoutRate: 0,
      creditRepaymentRate,
      monthsActive,
      currency,
    };
  }

  /** Score courant du tenant (features auto-dérivées). */
  async currentScore(tenantId: string): Promise<CreditScoreResult & { currency: string }> {
    const features = await this.deriveFeatures(tenantId);
    const result = await this.ai.scoreCredit(features);
    return { ...result, currency: features.currency };
  }

  /** Crée une demande de crédit : calcule le score puis décide APPROVED/REJECTED. */
  async createApplication(
    tenantId: string,
    dto: CreateLoanApplicationDto,
  ): Promise<LoanApplicationEntity> {
    const features = await this.deriveFeatures(tenantId);
    const currency = dto.currency ?? features.currency;
    const result = await this.ai.scoreCredit(features);

    const approved =
      result.maxLoanMinor > 0 && dto.requestedAmountMinor <= result.maxLoanMinor;
    const status: LoanApplicationStatus = approved ? 'APPROVED' : 'REJECTED';

    const entity = this.applications.create({
      id: randomUUID(),
      tenantId,
      requestedAmountMinor: dto.requestedAmountMinor,
      currency,
      score: result.score,
      grade: result.grade,
      maxLoanMinor: result.maxLoanMinor,
      recommendedTermDays: result.recommendedTermDays,
      status,
      factorsJson: JSON.stringify(result.factors),
    });
    return this.applications.save(entity);
  }

  /** Historique des demandes du tenant (cloisonné). */
  async listApplications(tenantId: string): Promise<LoanApplicationEntity[]> {
    return this.applications.find({ where: { tenantId }, order: { createdAt: 'DESC' } });
  }
}
