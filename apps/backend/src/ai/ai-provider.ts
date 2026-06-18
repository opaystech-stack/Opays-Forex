export interface UploadedFileLike {
  buffer: Buffer;
  originalname: string;
  size: number;
}

export interface OcrInvoiceResult {
  supplier?: string;
  date?: string;
  currency: string;
  totalMinor?: number;
  lines: Array<{
    label: string;
    quantity: number;
    unitPriceMinor: number;
    lineTotalMinor: number;
  }>;
}

export interface ParsedSaleDraft {
  action: string;
  quantity?: number;
  product?: string;
  unitPriceMinor?: number;
  currency: string;
}

export interface VoiceSaleResult {
  text: string;
  parsed: ParsedSaleDraft | null;
}

export interface AssistantAnswer {
  answer: string;
}

export interface CreditScoreFeaturesInput {
  monthlySalesMinor: number[];
  returnsRate: number;
  stockoutRate: number;
  creditRepaymentRate: number;
  monthsActive: number;
  currency?: string;
}

export interface CreditScoreFactorResult {
  name: string;
  impact: number;
  value: number;
}

export interface CreditScoreResult {
  score: number;
  grade: string;
  riskBand: string;
  maxLoanMinor: number;
  recommendedTermDays: number;
  factors: CreditScoreFactorResult[];
}

export interface AiProvider {
  ocrInvoice(file: UploadedFileLike): Promise<OcrInvoiceResult>;
  transcribeAndParse(input: {
    file?: UploadedFileLike;
    text?: string;
  }): Promise<VoiceSaleResult>;
  assistantAsk(tenantId: string, question: string): Promise<AssistantAnswer>;
  scoreCredit(features: CreditScoreFeaturesInput): Promise<CreditScoreResult>;
}

export const AI_PROVIDER = 'AI_PROVIDER';
