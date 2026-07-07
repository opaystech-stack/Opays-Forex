import { Injectable } from '@nestjs/common';
import {
  AiProvider,
  AssistantAnswer,
  CreditScoreFeaturesInput,
  CreditScoreResult,
  OcrInvoiceResult,
  UploadedFileLike,
  VoiceSaleResult,
} from './ai-provider';

/**
 * Provider IA relayant vers le microservice Python (AI_SERVICE_URL) via fetch.
 * Utilisé hors tests (NODE_ENV != test et AI_SERVICE_URL défini).
 */
@Injectable()
export class HttpAiProvider implements AiProvider {
  private readonly baseUrl = process.env.AI_SERVICE_URL ?? 'http://localhost:8000';

  private snakeToCamelOcr(raw: any): OcrInvoiceResult {
    return {
      supplier: raw.supplier,
      date: raw.date,
      currency: raw.currency,
      totalMinor: raw.total_minor,
      lines: (raw.lines ?? []).map((l: any) => ({
        label: l.label,
        quantity: l.quantity,
        unitPriceMinor: l.unit_price_minor,
        lineTotalMinor: l.line_total_minor,
      })),
    };
  }

  async ocrInvoice(file: UploadedFileLike): Promise<OcrInvoiceResult> {
    const fd = new FormData();
    fd.append('file', new Blob([new Uint8Array(file.buffer)]), file.originalname);
    const res = await fetch(`${this.baseUrl}/ocr/invoice`, { method: 'POST', body: fd });
    if (!res.ok) throw new Error(`AI OCR a échoué (${res.status})`);
    return this.snakeToCamelOcr(await res.json());
  }

  async transcribeAndParse(input: {
    file?: UploadedFileLike;
    text?: string;
  }): Promise<VoiceSaleResult> {
    const fd = new FormData();
    if (input.text) fd.append('text', input.text);
    if (input.file) fd.append('file', new Blob([new Uint8Array(input.file.buffer)]), input.file.originalname);
    const res = await fetch(`${this.baseUrl}/voice/transcribe`, { method: 'POST', body: fd });
    if (!res.ok) throw new Error(`AI voice a échoué (${res.status})`);
    const raw: any = await res.json();
    const p = raw.parsed;
    return {
      text: raw.text,
      parsed: p
        ? {
            action: p.action,
            quantity: p.quantity,
            product: p.product,
            unitPriceMinor: p.unit_price_minor,
            currency: p.currency,
          }
        : null,
    };
  }

  async assistantAsk(_tenantId: string, question: string): Promise<AssistantAnswer> {
    const res = await fetch(`${this.baseUrl}/assistant/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
    });
    if (!res.ok) throw new Error(`AI assistant a échoué (${res.status})`);
    return (await res.json()) as AssistantAnswer;
  }

  /** Relaie POST /credit/score (mapping snake_case ↔ camelCase). */
  async scoreCredit(features: CreditScoreFeaturesInput): Promise<CreditScoreResult> {
    const res = await fetch(`${this.baseUrl}/credit/score`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        monthly_sales_minor: features.monthlySalesMinor,
        returns_rate: features.returnsRate,
        stockout_rate: features.stockoutRate,
        credit_repayment_rate: features.creditRepaymentRate,
        months_active: features.monthsActive,
        currency: features.currency,
      }),
    });
    if (!res.ok) throw new Error(`AI credit score a échoué (${res.status})`);
    const raw: any = await res.json();
    return {
      score: raw.score,
      grade: raw.grade,
      riskBand: raw.risk_band,
      maxLoanMinor: raw.max_loan_minor,
      recommendedTermDays: raw.recommended_term_days,
      factors: (raw.factors ?? []).map((f: any) => ({
        name: f.name,
        impact: f.impact,
        value: f.value,
      })),
    };
  }
}
