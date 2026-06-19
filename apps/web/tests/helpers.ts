import { APIRequestContext, expect } from '@playwright/test';

/** URL de l'API backend (port 3000, démarré par la config Playwright). */
export const API_URL = 'http://localhost:3000';

export interface RegisteredUser {
  token: string;
  tenantId: string;
  phone: string;
  password: string;
  businessName: string;
}

/** Génère un numéro de téléphone unique pour éviter les collisions entre exécutions. */
export function uniquePhone(): string {
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`.slice(-9);
  return `+243${suffix}`;
}

/** Inscrit un nouveau commerçant via l'API et renvoie son contexte (token, tenant…). */
export async function registerMerchant(
  request: APIRequestContext,
  overrides: Partial<{ businessName: string; name: string; phone: string; password: string }> = {},
): Promise<RegisteredUser> {
  const phone = overrides.phone ?? uniquePhone();
  const password = overrides.password ?? 'motdepasse123';
  const businessName = overrides.businessName ?? 'Boutique E2E';
  const res = await request.post(`${API_URL}/auth/register`, {
    data: { businessName, name: overrides.name ?? 'Patron E2E', phone, password },
  });
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  return { token: body.accessToken, tenantId: body.user.tenantId, phone, password, businessName };
}

/** Crée un produit pour le tenant authentifié et renvoie son identifiant. */
export async function createProduct(
  request: APIRequestContext,
  token: string,
  product: { name: string; sellingPriceMinor: number; currency?: string },
): Promise<string> {
  const res = await request.post(`${API_URL}/products`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { currency: 'USD', ...product },
  });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).id;
}

/** Crée un lien de commande public pour un produit et renvoie le linkId. */
export async function createOrderLink(
  request: APIRequestContext,
  token: string,
  productId: string,
): Promise<string> {
  const res = await request.post(`${API_URL}/stores/order-links`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { productId },
  });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).linkId;
}
