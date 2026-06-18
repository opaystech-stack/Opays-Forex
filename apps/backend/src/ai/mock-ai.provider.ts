import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThanOrEqual, Repository } from 'typeorm';
import { SaleEntity } from '../sales/sale.entity';
import {
  AiProvider,
  AssistantAnswer,
  CreditScoreFeaturesInput,
  CreditScoreResult,
  OcrInvoiceResult,
  UploadedFileLike,
  VoiceSaleResult,
} from './ai-provider';
import { scoreCredit } from '../credit-scoring/domain/credit-score';

/**
 * Provider IA in-process (tests / MVP local) : résultats déterministes pour l'OCR et la
 * saisie vocale ; l'assistant calcule sur les données réelles du tenant (cloisonné).
 */
@Injectable()
export class MockAiProvider implements AiProvider {
  constructor(
    @InjectRepository(SaleEntity)
    private readonly sales: Repository<SaleEntity>,
  ) {}

  async ocrInvoice(file: UploadedFileLike): Promise<OcrInvoiceResult> {
    if (!file || file.size === 0) {
      throw new BadRequestException('Fichier vide');
    }
    return {
      supplier: 'Fournisseur Démo',
      date: '2025-06-01',
      currency: 'USD',
      totalMinor: 7500,
      lines: [
        { label: 'Robe wax', quantity: 3, unitPriceMinor: 2500, lineTotalMinor: 7500 },
      ],
    };
  }

  async transcribeAndParse(input: {
    file?: UploadedFileLike;
    text?: string;
  }): Promise<VoiceSaleResult> {
    if (!input.text?.trim() && !input.file) {
      throw new BadRequestException("Fournir 'file' (audio) ou 'text'");
    }
    const text = input.text?.trim() || "J'ai vendu trois robes rouges à vingt-cinq dollars";
    // Brouillon déterministe (le NLU réel est porté par le microservice Python).
    return {
      text,
      parsed: {
        action: 'vente',
        quantity: 3,
        product: 'robes rouges',
        unitPriceMinor: 2500,
        currency: 'USD',
      },
    };
  }

  async assistantAsk(tenantId: string, question: string): Promise<AssistantAnswer> {
    const q = question.toLowerCase();
    if (q.includes('vendu') || q.includes('chiffre') || q.includes("affaire")) {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const sales = await this.sales.find({
        where: { tenantId, createdAt: MoreThanOrEqual(startOfDay) },
      });
      const totalMinor = sales.reduce((s, sale) => s + sale.totalMinor, 0);
      const currency = sales[0]?.currency ?? 'USD';
      return {
        answer: `Aujourd'hui, vous avez réalisé ${(totalMinor / 100).toFixed(2)} ${currency} de ventes (${sales.length} transaction(s)).`,
      };
    }
    return { answer: "Je n'ai pas encore la réponse à cette question (assistant en cours d'enrichissement)." };
  }

  /** Scoring de crédit hors-ligne : appelle le domaine pur TS (déterministe, parité Python). */
  async scoreCredit(features: CreditScoreFeaturesInput): Promise<CreditScoreResult> {
    try {
      return scoreCredit(features);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
  }
}
