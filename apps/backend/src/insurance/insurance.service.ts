import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { CreditScoringService } from '../credit-scoring/credit-scoring.service';
import {
  BASE_RATE_MICRO,
  CoverageType,
  MIN_PREMIUM_MINOR,
  quotePremiumMinor,
  RiskBand,
} from './domain/insurance-math';
import { InsuranceProductEntity } from './insurance-product.entity';
import { InsurancePolicyEntity } from './insurance-policy.entity';
import { QuoteDto, SubscribeDto } from './dto/insurance.dto';

interface SeedProduct {
  code: string;
  name: string;
  coverageType: CoverageType;
}

const SEED_PRODUCTS: SeedProduct[] = [
  { code: 'STOCK-USD', name: 'Protection du stock', coverageType: 'STOCK_DAMAGE' },
  { code: 'THEFT-USD', name: 'Couverture vol', coverageType: 'THEFT' },
  { code: 'CREDIT-USD', name: 'Défaut de crédit client', coverageType: 'CREDIT_DEFAULT' },
  {
    code: 'BIZ-USD',
    name: "Interruption d'activité",
    coverageType: 'BUSINESS_INTERRUPTION',
  },
];

export interface QuoteResult {
  productCode: string;
  coverageType: CoverageType;
  currency: string;
  insuredAmountMinor: number;
  termDays: number;
  riskBand: RiskBand;
  premiumMinor: number;
}

function addDaysIso(start: Date, days: number): string {
  const d = new Date(start.getTime() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

@Injectable()
export class InsuranceService implements OnModuleInit {
  constructor(
    @InjectRepository(InsuranceProductEntity)
    private readonly products: Repository<InsuranceProductEntity>,
    @InjectRepository(InsurancePolicyEntity)
    private readonly policies: Repository<InsurancePolicyEntity>,
    private readonly creditScoring: CreditScoringService,
  ) {}

  /** Seed du catalogue global (lecture seule) au démarrage, idempotent. */
  async onModuleInit(): Promise<void> {
    for (const seed of SEED_PRODUCTS) {
      const existing = await this.products.findOne({ where: { code: seed.code } });
      if (!existing) {
        await this.products.save(
          this.products.create({
            code: seed.code,
            name: seed.name,
            coverageType: seed.coverageType,
            currency: 'USD',
            baseRateMicro: BASE_RATE_MICRO[seed.coverageType],
            minPremiumMinor: MIN_PREMIUM_MINOR,
            active: true,
          }),
        );
      }
    }
  }

  listProducts(): Promise<InsuranceProductEntity[]> {
    return this.products.find({ where: { active: true } });
  }

  private async resolveRiskBand(tenantId: string): Promise<RiskBand> {
    const score = await this.creditScoring.currentScore(tenantId);
    return score.riskBand as RiskBand;
  }

  private async priceQuote(
    tenantId: string,
    dto: QuoteDto | SubscribeDto,
  ): Promise<{ product: InsuranceProductEntity; result: QuoteResult }> {
    const product = await this.products.findOne({
      where: { code: dto.productCode, active: true },
    });
    if (!product) {
      throw new NotFoundException(`Produit d'assurance introuvable: ${dto.productCode}`);
    }
    const riskBand = await this.resolveRiskBand(tenantId);
    let premiumMinor: number;
    try {
      premiumMinor = quotePremiumMinor({
        coverageType: product.coverageType,
        insuredAmountMinor: dto.insuredAmountMinor,
        termDays: dto.termDays,
        riskBand,
      });
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    return {
      product,
      result: {
        productCode: product.code,
        coverageType: product.coverageType,
        currency: product.currency,
        insuredAmountMinor: dto.insuredAmountMinor,
        termDays: dto.termDays,
        riskBand,
        premiumMinor,
      },
    };
  }

  /** Devis (réutilise le risk_band du scoring du tenant) — aucune persistance. */
  async quote(tenantId: string, dto: QuoteDto): Promise<QuoteResult> {
    const { result } = await this.priceQuote(tenantId, dto);
    return result;
  }

  /** Souscription : crée une police ACTIVE avec prime figée. */
  async subscribe(tenantId: string, dto: SubscribeDto): Promise<InsurancePolicyEntity> {
    const { result } = await this.priceQuote(tenantId, dto);
    const now = new Date();
    const entity = this.policies.create({
      id: randomUUID(),
      tenantId,
      productCode: result.productCode,
      coverageType: result.coverageType,
      currency: result.currency,
      insuredAmountMinor: result.insuredAmountMinor,
      premiumMinor: result.premiumMinor,
      termDays: result.termDays,
      startDate: now.toISOString().slice(0, 10),
      endDate: addDaysIso(now, result.termDays),
      status: 'ACTIVE',
    });
    return this.policies.save(entity);
  }

  /** Polices du tenant (cloisonné). */
  listPolicies(tenantId: string): Promise<InsurancePolicyEntity[]> {
    return this.policies.find({ where: { tenantId }, order: { createdAt: 'DESC' } });
  }

  /** Annulation d'une police du tenant. */
  async cancel(tenantId: string, id: string): Promise<InsurancePolicyEntity> {
    const policy = await this.policies.findOne({ where: { id, tenantId } });
    if (!policy) {
      throw new NotFoundException(`Police introuvable: ${id}`);
    }
    policy.status = 'CANCELLED';
    return this.policies.save(policy);
  }
}
