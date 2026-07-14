/**
 * @jest-environment node
 *
 * Tests unitaires — client de requête sémantique (RAG), tâche 16.1.
 *
 * Feature: mobile-expo-rewrite
 * Requirements:
 *   - 16.3 : la requête est transmise SANS paramètre de source (délégation au Routeur_Semantique).
 *   - 16.5 : budget de temps borné (expiration -> erreur de timeout).
 *   - 16.6 : indisponibilité/expiration -> `SemanticQueryError` exploitable par la présentation.
 *   - 16.7 : isolation tenant + magasin appliquée de façon défensive.
 *
 * Le transport réseau est simulé (mock) : la logique de délégation, de budget de temps et
 * d'isolation est testée indépendamment de l'I/O réelle.
 */
import { describe, it, expect, jest } from '@jest/globals';
import {
  HttpSemanticQueryClient,
  SemanticQueryError,
  type RagResult,
  type SemanticQueryRequest,
  type SemanticQueryTransport,
} from './semantic-query-client';
import {
  FetchSemanticQueryTransport,
  SEMANTIC_QUERY_PATH,
  type FetchLike,
} from './fetch-semantic-query-transport';
import type { TenantContext } from './repository';

const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };

function result(over: Partial<RagResult> = {}): RagResult {
  return {
    id: 'r1',
    title: 'Titre',
    snippet: 'Extrait',
    tenantId: 'boss-1',
    storeId: 'store-1',
    ...over,
  };
}

describe('HttpSemanticQueryClient (tâche 16.1)', () => {
  it('transmet la requête SANS paramètre de source (Req. 16.3)', async () => {
    let captured: SemanticQueryRequest | null = null;
    const transport: SemanticQueryTransport = {
      query: async (req) => {
        captured = req;
        return [result()];
      },
    };
    const client = new HttpSemanticQueryClient(transport);

    await client.ask(CTX, 'combien ai-je vendu hier ?');

    expect(captured).not.toBeNull();
    const sent = captured as unknown as SemanticQueryRequest;
    // La charge utile ne contient QUE tenantId, storeId et query — aucun champ de source.
    expect(Object.keys(sent).sort()).toEqual(['query', 'storeId', 'tenantId']);
    expect(sent).not.toHaveProperty('source');
    expect(sent.query).toBe('combien ai-je vendu hier ?');
  });

  it('restreint les résultats au tenant ET au magasin actifs (Req. 16.7)', async () => {
    const transport: SemanticQueryTransport = {
      query: async () => [
        result({ id: 'ok' }),
        result({ id: 'autre-tenant', tenantId: 'boss-2' }),
        result({ id: 'autre-magasin', storeId: 'store-2' }),
      ],
    };
    const client = new HttpSemanticQueryClient(transport);

    const results = await client.ask(CTX, 'stock ?');

    expect(results.map((r) => r.id)).toEqual(['ok']);
  });

  it('lève SemanticQueryError(timeout) lorsque le budget de temps est dépassé (Req. 16.5/16.6)', async () => {
    // Transport qui ne répond jamais avant l'expiration ; il s'annule sur abort.
    const transport: SemanticQueryTransport = {
      query: (_req, signal) =>
        new Promise<readonly RagResult[]>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    };
    const client = new HttpSemanticQueryClient(transport, { timeoutMs: 10 });

    await expect(client.ask(CTX, 'lent ?')).rejects.toMatchObject({
      name: 'SemanticQueryError',
      reason: 'timeout',
    });
  });

  it('convertit toute défaillance du transport en SemanticQueryError(unavailable) (Req. 16.6)', async () => {
    const transport: SemanticQueryTransport = {
      query: async () => {
        throw new Error('connexion refusée');
      },
    };
    const client = new HttpSemanticQueryClient(transport);

    await expect(client.ask(CTX, 'panne ?')).rejects.toBeInstanceOf(SemanticQueryError);
    await expect(client.ask(CTX, 'panne ?')).rejects.toMatchObject({ reason: 'unavailable' });
  });
});

describe('FetchSemanticQueryTransport (adaptateur réseau)', () => {
  it('poste un corps SANS champ de source et mappe les résultats (Req. 16.3)', async () => {
    let capturedUrl = '';
    let capturedBody: Record<string, unknown> = {};
    const fetchImpl = jest.fn<FetchLike>(async (url, init) => {
      capturedUrl = url;
      capturedBody = JSON.parse(init.body) as Record<string, unknown>;
      return {
        ok: true,
        status: 200,
        json: async () => [result({ id: 'a' }), { id: 'mal-formé' }],
      };
    });
    const transport = new FetchSemanticQueryTransport({
      baseUrl: 'https://api.example.com/',
      fetchImpl,
    });

    const ctrl = new AbortController();
    const results = await transport.query(
      { tenantId: 'boss-1', storeId: 'store-1', query: 'x' },
      ctrl.signal,
    );

    expect(capturedUrl).toBe(`https://api.example.com${SEMANTIC_QUERY_PATH}`);
    expect(Object.keys(capturedBody).sort()).toEqual(['query', 'storeId', 'tenantId']);
    expect(capturedBody).not.toHaveProperty('source');
    // Seule l'entrée bien formée est conservée.
    expect(results.map((r) => r.id)).toEqual(['a']);
  });

  it('échoue si la réponse backend n’est pas valide (statut ≠ 2xx)', async () => {
    const fetchImpl = jest.fn<FetchLike>(async () => ({
      ok: false,
      status: 503,
      json: async () => ({}),
    }));
    const transport = new FetchSemanticQueryTransport({
      baseUrl: 'https://api.example.com',
      fetchImpl,
    });

    await expect(
      transport.query({ tenantId: 'boss-1', storeId: 'store-1', query: 'x' }, new AbortController().signal),
    ).rejects.toThrow();
  });
});
