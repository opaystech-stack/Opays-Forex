// Client API d'OpaysBiz (web). Injecte le JWT et cible NEXT_PUBLIC_API_URL.
const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

const TOKEN_KEY = 'opb_token';
const USER_KEY = 'opb_user';

export interface AuthUser {
  id: string;
  tenantId: string;
  name: string;
  phone: string;
  role: string;
}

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
    window.localStorage.removeItem(USER_KEY);
  }
}

export function getStoredUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function setStoredUser(user: AuthUser): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  }
}

export function clearStoredUser(): void {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(USER_KEY);
  }
}

export interface ApiError {
  status: number;
  message: string;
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
    let message = res.statusText;
    try {
      const body = await res.json();
      message = body.message ?? body.error ?? JSON.stringify(body);
    } catch {
      try {
        message = await res.text();
      } catch {
        // ignore
      }
    }
    const err = new Error(message) as Error & ApiError;
    err.status = res.status;
    throw err;
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

// Types des payloads (déclarés en dehors des appels génériques pour éviter les ambiguïtés TS).
export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export interface DashboardResponse {
  todaySalesMinor: number;
  todaySalesCount: number;
  lowStockCount: number;
  topProducts: Array<{ productId: string; name: string; quantity: number }>;
}

export interface ForecastResponse {
  predictions: number[];
  dailyAverageMinor: number;
}

export interface ProductDto {
  id: string;
  name: string;
  sellingPriceMinor: number;
  currency: string;
}

export interface ApiKeyDto {
  id: string;
  name: string;
  prefix: string;
  revoked: boolean;
}

export interface CreateApiKeyResponse {
  id: string;
  name: string;
  prefix: string;
  key: string;
}

export interface WebhookDto {
  id: string;
  url: string;
  events: string[];
  active: boolean;
}

export interface PlanDto {
  code: string;
  name: string;
  priceMonthlyMinor: number;
  currency: string;
  maxStores: number;
  maxUsers: number;
  maxApiKeys: number;
  features: string[];
}

export interface SubscriptionDto {
  planCode: string;
  status: string;
  plan: PlanDto;
  usage: { stores: number; users: number };
}

export interface CountryProfile {
  code: string;
  name: string;
  defaultCurrency: string;
  defaultLocale: string;
  vatRatePercent: number;
  timezone: string;
  taxIdLabel: string;
}

export interface FxRate {
  rateMicro: number;
}

export interface CreditScoreResult {
  score: number;
  grade: string;
  riskBand: string;
  reasons: string[];
  factors: Array<{ name: string; value: number; impact: number }>;
  maxLoanMinor: number;
  recommendedTermDays: number;
}

export interface LoanApplication {
  id: string;
  requestedAmountMinor: number;
  currency: string;
  score: number;
  grade: string;
  maxLoanMinor: number;
  recommendedTermDays: number;
  status: string;
  createdAt: string;
}

export interface InsuranceProduct {
  code: string;
  name: string;
  coverageType: string;
  currency: string;
}

export interface InsuranceQuote {
  productCode: string;
  coverageType: string;
  currency: string;
  insuredAmountMinor: number;
  termDays: number;
  riskBand: string;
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
  status: string;
  createdAt: Date;
}

export interface PlatformStats {
  tenantCount: number;
  userCount: number;
  storeCount: number;
  suspendedCount: number;
  planDistribution: Record<string, number>;
}

export interface PlatformTenant {
  id: string;
  name: string;
  status: string;
  planCode: string;
  userCount: number;
  storeCount: number;
}

export interface PublicLink {
  businessName: string;
  productName: string;
  unitPriceMinor: number;
  currency: string;
}

export interface AssistantResponse {
  answer: string;
}

export const api = {
  login: (phone: string, password: string) =>
    request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ phone, password }),
    }),
  me: () => request<AuthUser>('/auth/me'),
  googleAuthUrl: () => `${BASE_URL}/auth/google`,
  register: (body: { businessName: string; name: string; phone: string; password: string }) =>
    request<LoginResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  saveOnboarding: (body: { sector: string; role: string; businessName?: string }) =>
    request<LoginResponse>('/auth/onboarding', { method: 'POST', body: JSON.stringify(body) }),
  dashboard: () => request<DashboardResponse>('/analytics/dashboard'),
  forecast: (days = 7) => request<ForecastResponse>(`/analytics/forecast?days=${days}`),
  products: () => request<ProductDto[]>('/products'),
  createProduct: (body: { name: string; sellingPriceMinor: number; currency: string; sku?: string; barcode?: string; lowStockThreshold?: number; category?: string }) => request('/products', { method: 'POST', body: JSON.stringify(body) }),
  updateProduct: (id: string, body: Partial<{ name: string; sellingPriceMinor: number; currency: string; sku?: string; barcode?: string; lowStockThreshold?: number; category?: string }>) => request(`/products/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteProduct: (id: string) => request<void>(`/products/${id}`, { method: 'DELETE' }),
  assistantAsk: (question: string) => request<AssistantResponse>('/ai/assistant/ask', {
    method: 'POST',
    body: JSON.stringify({ question }),
  }),
  semanticQuery: (question: string) => request<AssistantResponse>('/ai/semantic-query', {
    method: 'POST',
    body: JSON.stringify({ question }),
  }),
  sales: () => request<Array<{ id: string; totalMinor: number; currency: string; createdAt: string; customerId?: string | null }>>('/sales'),
  createSale: (body: { lines: Array<{ productId: string; quantity: number; unitPriceMinor: number; lineDiscountMinor?: number }>; currency?: string; customerId?: string; storeId?: string; discountMinor?: number }) =>
    request<{ id: string; totalMinor: number; currency: string; createdAt: string; customerId?: string | null }>('/sales', { method: 'POST', body: JSON.stringify(body) }),
  deleteSale: (id: string) => request<void>(`/sales/${id}`, { method: 'DELETE' }),
  customers: () => request<Array<{ id: string; name: string; phone: string; note?: string }>>('/customers'),
  createCustomer: (body: { name: string; phone?: string; note?: string }) => request('/customers', { method: 'POST', body: JSON.stringify(body) }),
  updateCustomer: (id: string, body: { name?: string; phone?: string; note?: string }) => request(`/customers/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteCustomer: (id: string) => request<void>(`/customers/${id}`, { method: 'DELETE' }),
  stockMovements: (productId?: string, storeId?: string) => request<Array<{ id: string; productId: string; type: string; quantity: number; unitCostMinor?: number | null; reason?: string | null; saleId?: string | null; createdAt: string }>>(`/stock/movements${productId ? `?productId=${productId}` : ''}${storeId ? `${productId ? '&' : '?'}storeId=${storeId}` : ''}`),
  expenses: () => request<Array<{ id: string; storeId: string; amountMinor: number; currency: string; category: string; description?: string | null; createdAt: string }>>('/expenses'),
  createExpense: (body: { storeId: string; amountMinor: number; currency: string; category: string; description?: string }) => request('/expenses', { method: 'POST', body: JSON.stringify(body) }),
  validateExpense: (id: string) => request(`/expenses/${id}/validate`, { method: 'POST' }),
  // Équipe / RH
  team: () => request<Array<{ id: string; name: string; phone: string; role: string; isActive: boolean; createdAt: string }>>('/team'),
  inviteTeamMember: (body: { name: string; phone: string; role: string }) => request('/team/invite', { method: 'POST', body: JSON.stringify(body) }),
  updateTeamMember: (id: string, body: { name?: string; role?: string; isActive?: boolean }) => request(`/team/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  removeTeamMember: (id: string) => request<void>(`/team/${id}`, { method: 'DELETE' }),
  // Transferts de stock inter-boutiques
  transfers: () => request<Array<{ id: string; productId: string; fromStoreId: string; toStoreId: string; quantity: number; status: string; unitCostMinor?: number | null; createdAt: string }>>('/transfers'),
  createTransfer: (body: { productId: string; fromStoreId: string; toStoreId: string; quantity: number }) => request<{ id: string; status: string }>('/transfers', { method: 'POST', body: JSON.stringify(body) }),
  shipTransfer: (id: string) => request<{ id: string; status: string }>(`/transfers/${id}/ship`, { method: 'POST' }),
  receiveTransfer: (id: string) => request<{ id: string; status: string }>(`/transfers/${id}/receive`, { method: 'POST' }),
  cancelTransfer: (id: string) => request<{ id: string; status: string }>(`/transfers/${id}/cancel`, { method: 'POST' }),
  // Boutiques
  stores: () => request<Array<{ id: string; name: string; location?: string | null; latitude?: number | null; longitude?: number | null; createdAt: string }>>('/stores'),
  createStore: (body: { name: string; location?: string; latitude?: number; longitude?: number }) => request('/stores', { method: 'POST', body: JSON.stringify(body) }),
  updateStore: (id: string, body: { name?: string; location?: string; latitude?: number; longitude?: number }) => request(`/stores/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  // Matching géospatial B2B2C (route service-to-service ; en recette, appelable
  // sans clé via le fallback dev-oip-api-key du backend).
  searchNearby: (params: { lat: number; lng: number; radius?: number; query: string }) => {
    const qs = new URLSearchParams({
      lat: String(params.lat),
      lng: String(params.lng),
      query: params.query,
    });
    if (params.radius != null) qs.set('radius', String(params.radius));
    return request<Array<{
      store: { id: string; tenantId: string; name: string; location?: string | null; latitude: number; longitude: number; distanceKm: number };
      product: { id: string; name: string; sku: string; sellingPriceMinor: number; currency: string };
      availableQuantity: number;
    }>>(`/api/inventory/search-nearby?${qs.toString()}`);
  },
  createInvoice: (body: { saleId: string }) => request<{ id: string; number: string; saleId: string; totalMinor: number; currency: string; customerId?: string | null }>('/invoices', { method: 'POST', body: JSON.stringify(body) }),
  downloadInvoicePdf: (id: string) => fetch(`${BASE_URL}/invoices/${id}/pdf`, {
    headers: { Authorization: `Bearer ${getToken() ?? ''}` },
  }).then(async (res) => {
    if (!res.ok) throw new Error('PDF indisponible');
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `facture-${id.slice(0, 8)}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  }),
  // Développeurs : clés d'API & webhooks
  createApiKey: (name: string) =>
    request<CreateApiKeyResponse>('/api-keys', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  listApiKeys: () => request<ApiKeyDto[]>('/api-keys'),
  revokeApiKey: (id: string) => request<void>(`/api-keys/${id}/revoke`, { method: 'POST' }),
  listWebhooks: () => request<WebhookDto[]>('/webhooks'),
  createWebhook: (url: string, events: string[]) => request('/webhooks', { method: 'POST', body: JSON.stringify({ url, events }) }),
  toggleWebhook: (id: string, active: boolean) => request<void>(`/webhooks/${id}/toggle`, { method: 'POST', body: JSON.stringify({ active }) }),
  // Abonnements
  getSubscription: () => request<SubscriptionDto>('/subscription'),
  listPlans: () => request<PlanDto[]>('/subscription/plans'),
  changePlan: (planCode: string) => request('/subscription/change', { method: 'POST', body: JSON.stringify({ planCode }) }),
  // Paramètres / localisation
  listCountries: () => request<CountryProfile[]>('/reference/countries'),
  getFxRate: (from: string, to: string) => request<FxRate>(`/reference/fx?from=${from}&to=${to}`),
  // Financement
  creditScore: () => request<CreditScoreResult>('/credit-scoring/score'),
  applyLoan: (body: { requestedAmountMinor: number; currency?: string }) =>
    request('/credit-scoring/applications', { method: 'POST', body: JSON.stringify(body) }),
  listLoanApplications: () => request<LoanApplication[]>('/credit-scoring/applications'),
  insuranceProducts: () => request<InsuranceProduct[]>('/insurance/products'),
  quoteInsurance: (body: { productCode: string; insuredAmountMinor: number; termDays: number }) =>
    request<InsuranceQuote>('/insurance/quote', { method: 'POST', body: JSON.stringify(body) }),
  listPolicies: () => request<InsurancePolicy[]>('/insurance/policies'),
  subscribeInsurance: (body: { productCode: string; insuredAmountMinor: number; termDays: number }) =>
    request('/insurance/policies', { method: 'POST', body: JSON.stringify(body) }),
  // Plateforme
  platformStats: () => request<PlatformStats>('/platform/stats'),
  platformTenants: () => request<PlatformTenant[]>('/platform/tenants'),
  platformSetPlan: (tenantId: string, planCode: string) =>
    request(`/platform/tenants/${tenantId}/plan`, {
      method: 'POST',
      body: JSON.stringify({ planCode }),
    }),
  platformSuspend: (tenantId: string) => request<void>(`/platform/tenants/${tenantId}/suspend`, { method: 'POST' }),
  platformActivate: (tenantId: string) => request<void>(`/platform/tenants/${tenantId}/activate`, { method: 'POST' }),
};

export const publicApi = {
  getLink: (linkId: string) => request<PublicLink>(`/public/order-links/${linkId}`),
  submitOrder: (linkId: string, body: Record<string, unknown>) =>
    request(`/public/orders/${linkId}`, { method: 'POST', body: JSON.stringify(body) }),
};

export const publicGetLink = (linkId: string) => publicApi.getLink(linkId);
export async function publicSubmitOrder(linkId: string, body: Record<string, unknown>): Promise<void> {
  await publicApi.submitOrder(linkId, body);
}

const ZERO_DECIMAL_CURRENCIES = new Set(['XOF', 'XAF']);

export function formatMoney(minor: number, currency = 'USD'): string {
  if (ZERO_DECIMAL_CURRENCIES.has(currency)) {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).format(minor);
  }
  const major = minor / 100;
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency,
  }).format(major);
}

export function toMinor(amount: string | number, currency = 'USD'): number {
  const factor = ZERO_DECIMAL_CURRENCIES.has(currency) ? 1 : 100;
  return Math.round(parseFloat(String(amount || '0')) * factor);
}

export const ALL_FEATURE_KEYS = [
  'SALES',
  'STOCK',
  'CUSTOMERS',
  'INVOICES',
  'MULTISTORE',
  'EMPLOYEES',
  'AI_ASSISTANT',
  'WHATSAPP',
  'API_WEBHOOKS',
  'CREDIT',
  'INSURANCE',
  'ANALYTICS_ADVANCED',
];

export const FEATURE_LABELS: Record<string, string> = {
  SALES: 'Ventes',
  STOCK: 'Stock',
  CUSTOMERS: 'Clients',
  INVOICES: 'Factures',
  MULTISTORE: 'Multi-boutiques',
  EMPLOYEES: 'Employés',
  AI_ASSISTANT: 'Assistant IA',
  WHATSAPP: 'WhatsApp',
  API_WEBHOOKS: 'API & Webhooks',
  CREDIT: 'Crédit',
  INSURANCE: 'Assurance',
  ANALYTICS_ADVANCED: 'Analytics avancé',
};
