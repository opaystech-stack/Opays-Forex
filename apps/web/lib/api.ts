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
};

export function formatMoney(minor: number, currency = 'USD'): string {
  return `${(minor / 100).toFixed(2)} ${currency}`;
}
