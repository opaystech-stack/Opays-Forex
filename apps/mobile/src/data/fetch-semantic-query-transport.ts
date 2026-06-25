// Transport HTTP concret du client de requête sémantique (TLS 1.3 en production).
//
// Feature: mobile-expo-rewrite — tâche 16.1.
//
// Implémente `SemanticQueryTransport` au-dessus de `fetch`. Reste DERRIÈRE l'abstraction
// `SemanticQueryTransport` : la logique de délégation de source (Req. 16.3), de budget de temps
// (Req. 16.5) et d'isolation (Req. 16.7) vit dans `HttpSemanticQueryClient` et est testée avec un
// transport simulé. Ce fichier n'est qu'un adaptateur réseau mince.
//
// Sécurité : l'URL de base provient d'une variable d'environnement publique Expo
// (`EXPO_PUBLIC_API_BASE_URL`) ; aucun secret n'est codé en dur. La requête ne transmet AUCUN
// champ de source (Req. 16.3).

import type {
  RagResult,
  SemanticQueryRequest,
  SemanticQueryTransport,
} from './semantic-query-client';

/** Endpoint relatif de requête IA exposé par le backend (Routeur_Semantique en amont). */
export const SEMANTIC_QUERY_PATH = '/ai/query';

/** Type minimal de `fetch` requis (injectable pour les tests). */
export type FetchLike = (
  input: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body: string;
    signal: AbortSignal;
  },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

export interface FetchSemanticQueryTransportOptions {
  /** URL de base de l'API backend (sans slash final). */
  readonly baseUrl: string;
  /** Implémentation de `fetch` (défaut : `globalThis.fetch`). */
  readonly fetchImpl?: FetchLike;
}

/** Transport HTTP du client de requête sémantique. */
export class FetchSemanticQueryTransport implements SemanticQueryTransport {
  private readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;

  constructor(options: FetchSemanticQueryTransportOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    const globalFetch = (globalThis as { fetch?: FetchLike }).fetch;
    const fetchImpl = options.fetchImpl ?? globalFetch;
    if (fetchImpl === undefined) {
      throw new Error('Aucune implémentation de fetch disponible pour le transport sémantique.');
    }
    this.fetchImpl = fetchImpl;
  }

  async query(
    request: SemanticQueryRequest,
    signal: AbortSignal,
  ): Promise<readonly RagResult[]> {
    const response = await this.fetchImpl(`${this.baseUrl}${SEMANTIC_QUERY_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Aucun champ de source dans le corps (Req. 16.3).
      body: JSON.stringify({
        tenantId: request.tenantId,
        storeId: request.storeId,
        query: request.query,
      }),
      signal,
    });

    if (!response.ok) {
      throw new Error(`Réponse du Routeur_Semantique non valide (statut ${response.status}).`);
    }

    const payload = (await response.json()) as unknown;
    return mapResults(payload);
  }
}

/** Mappe défensivement la réponse backend en `RagResult[]` (ignore les entrées mal formées). */
function mapResults(payload: unknown): readonly RagResult[] {
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray((payload as { results?: unknown[] })?.results)
      ? (payload as { results: unknown[] }).results
      : [];

  const results: RagResult[] = [];
  for (const raw of list) {
    if (raw === null || typeof raw !== 'object') {
      continue;
    }
    const r = raw as Record<string, unknown>;
    if (
      typeof r['id'] === 'string' &&
      typeof r['title'] === 'string' &&
      typeof r['snippet'] === 'string' &&
      typeof r['tenantId'] === 'string' &&
      typeof r['storeId'] === 'string'
    ) {
      results.push({
        id: r['id'],
        title: r['title'],
        snippet: r['snippet'],
        tenantId: r['tenantId'],
        storeId: r['storeId'],
      });
    }
  }
  return results;
}
