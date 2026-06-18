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

export interface AiProvider {
  ocrInvoice(file: UploadedFileLike): Promise<OcrInvoiceResult>;
  transcribeAndParse(input: {
    file?: UploadedFileLike;
    text?: string;
  }): Promise<VoiceSaleResult>;
  assistantAsk(tenantId: string, question: string): Promise<AssistantAnswer>;
}

export const AI_PROVIDER = 'AI_PROVIDER';
