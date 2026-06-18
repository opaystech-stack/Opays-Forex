// Client API d'OpaysBiz (web). Injecte le JWT et cible NEXT_PUBLIC_API_URL.
const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

const TOKEN_KEY = 'opb_token';

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(TOKEN_KEY, token);
  }
}

export function clearToken(): void {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(TOKEN_KEY);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });
  if (!res.ok) {
    const message = await res.text();
    throw new Error(`Erreur ${res.status}: ${message}`);
  }
  return (await res.json()) as T;
}

export const api = {
  login: (phone: string, password: string) =>
    request<{ accessToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone, password }),
    }),
  dashboard: () =>
    request<{
      todaySalesMinor: number;
      todaySalesCount: number;
      lowStockCount: number;
      topProducts: Array<{ productId: string; name: string; quantity: number }>;
    }>('/analytics/dashboard'),
  forecast: (days = 7) =>
    request<{ predictions: number[]; dailyAverageMinor: number }>(
      `/analytics/forecast?days=${days}`,
    ),
  products: () =>
    request<Array<{ id: string; name: string; sellingPriceMinor: number; currency: string }>>(
      '/products',
    ),
  createProduct: (body: { name: string; sellingPriceMinor: number; currency: string }) =>
    request('/products', { method: 'POST', body: JSON.stringify(body) }),
  assistantAsk: (question: string) =>
    request<{ answer: string }>('/ai/assistant/ask', {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),
  // --- Développeurs : clés d'API & webhooks ---
  createApiKey: (name: string) =>
    request<{ id: string; name: string; prefix: string; key: string }>('/api-keys', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  listApiKeys: () =>
    request<Array<{ id: string; name: string; prefix: string; revoked: boolean }>>('/api-keys'),
  revokeApiKey: (id: string) =>
    request(`/api-keys/${id}/revoke`, { method: 'POST' }),
  createWebhook: (url: string, events: string[]) =>
    request('/webhooks', { method: 'POST', body: JSON.stringify({ url, events }) }),
  listWebhooks: () =>
    request<Array<{ id: string; url: string; events: string[]; active: boolean }>>('/webhooks'),

  // --- Phase 11 : services financiers (micro-crédit) ---
  creditScore: () => request<CreditScoreResult>('/credit-scoring/score'),
  createLoanApplication: (amountMinor: number, currency: string) =>
    request<LoanApplication>('/credit-scoring/applications', {
      method: 'POST',
      body: JSON.stringify({ requestedAmountMinor: amountMinor, currency }),
    }),
  listLoanApplications: () => request<LoanApplication[]>('/credit-scoring/applications'),

  // --- Phase 11 : micro-assurance ---
  insuranceProducts: () => request<InsuranceProduct[]>('/insurance/products'),
  insuranceQuote: (body: {
    productCode: string;
    insuredAmountMinor: number;
    termDays: number;
  }) =>
    request<InsuranceQuote>('/insurance/quote', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  subscribeInsurance: (body: {
    productCode: string;
    insuredAmountMinor: number;
    termDays: number;
  }) =>
    request<InsurancePolicy>('/insurance/policies', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  listPolicies: () => request<InsurancePolicy[]>('/insurance/policies'),

  // --- Phase 11 : référentiel multi-pays / multi-devises ---
  listCountries: () => request<CountryProfile[]>('/reference/countries'),
  getFxRate: (from: string, to: string) =>
    request<FxRate>(`/reference/fx?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
};

// --- Types Phase 11 (alignés sur les contrats backend, section 1-3 du spec) ---

export interface CreditScoreFactor {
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
  factors: CreditScoreFactor[];
}

export interface LoanApplication {
  id: string;
  requestedAmountMinor: number;
  currency: string;
  score: number;
  grade: string;
  maxLoanMinor: number;
  recommendedTermDays: number;
  status: 'SCORED' | 'APPROVED' | 'REJECTED' | 'DISBURSED';
  factors?: CreditScoreFactor[];
  createdAt: string;
}

export interface InsuranceProduct {
  code: string;
  name: string;
  coverageType: string;
  currency: string;
  baseRateMicro: number;
  minPremiumMinor: number;
  active: boolean;
}

export interface InsuranceQuote {
  productCode: string;
  coverageType: string;
  currency: string;
  insuredAmountMinor: number;
  termDays: number;
  premiumMinor: number;
}

export interface InsurancePolicy {
  id: string;
  productCode: string;
  coverageType: string;
  currency: string;
  insuredAmountMinor: number;
  premiumMinor: number;
  termDays: number;
  startDate: string;
  endDate: string;
  status: 'QUOTED' | 'ACTIVE' | 'LAPSED' | 'CANCELLED';
  createdAt: string;
}

export interface CountryProfile {
  code: string;
  name: string;
  defaultCurrency: string;
  defaultLocale: 'fr' | 'en';
  timezone: string;
  vatRatePercent: number;
  taxIdLabel: string;
}

export interface FxRate {
  from: string;
  to: string;
  rateMicro: number;
}

// Devises sans centime (unité mineure = unité majeure) : XOF, XAF.
const ZERO_DECIMAL_CURRENCIES = new Set(['XOF', 'XAF']);

export function minorUnitDigits(currency: string): number {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 0 : 2;
}

export function formatMoney(minor: number, currency = 'USD'): string {
  const digits = minorUnitDigits(currency);
  const divisor = digits === 0 ? 1 : 100;
  return `${(minor / divisor).toFixed(digits)} ${currency}`;
}

// Convertit une saisie en unité majeure (ex. "150.50") vers des unités mineures entières
// en respectant le nombre de décimales de la devise (0 pour XOF/XAF, 2 sinon).
export function toMinor(major: string | number, currency = 'USD'): number {
  const value = typeof major === 'number' ? major : parseFloat(major || '0');
  if (!Number.isFinite(value)) return 0;
  const multiplier = minorUnitDigits(currency) === 0 ? 1 : 100;
  return Math.round(value * multiplier);
}

// --- API PUBLIQUE (sans authentification) : liens de commande ---

export interface PublicLink {
  linkId: string;
  productName: string;
  unitPriceMinor: number;
  currency: string;
  businessName: string;
}

export async function publicGetLink(linkId: string): Promise<PublicLink> {
  const res = await fetch(`${BASE_URL}/public/order-links/${linkId}`);
  if (!res.ok) throw new Error(`Lien introuvable (${res.status})`);
  return (await res.json()) as PublicLink;
}

export async function publicSubmitOrder(
  linkId: string,
  body: { customerName: string; customerPhone: string; address?: string; quantity: number },
): Promise<{ orderId: string; status: string }> {
  const res = await fetch(`${BASE_URL}/public/orders/${linkId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Échec de l'envoi (${res.status})`);
  return (await res.json()) as { orderId: string; status: string };
}
