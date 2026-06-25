/**
 * @jest-environment node
 *
 * Tests unitaires — store Zustand de la requête IA (tâche 16.1).
 *
 * Feature: mobile-expo-rewrite
 * Requirements:
 *   - 16.4 : les résultats forment une liste continue unique (pas de regroupement par source).
 *   - 16.5 : statut « loading » publié pendant la requête.
 *   - 16.6 : sur erreur, la requête saisie est CONSERVÉE pour un réessai sans ressaisie.
 *
 * Le client est simulé (mock) : on teste l'orchestration du store, pas l'I/O réseau.
 */
import { describe, it, expect, beforeEach } from '@jest/globals';
import { useAiQueryStore } from './ai-query-store';
import {
  SemanticQueryError,
  type RagResult,
  type SemanticQueryClient,
} from '../../data/semantic-query-client';
import type { TenantContext } from '../../data/repository';

const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };

function res(id: string): RagResult {
  return { id, title: `T-${id}`, snippet: `S-${id}`, tenantId: 'boss-1', storeId: 'store-1' };
}

beforeEach(() => {
  useAiQueryStore.getState().reset();
});

describe('useAiQueryStore.submit', () => {
  it('publie les résultats en cas de succès (Req. 16.4)', async () => {
    const client: SemanticQueryClient = {
      ask: async () => [res('a'), res('b')],
    };
    useAiQueryStore.getState().setQuery('ventes ?');

    await useAiQueryStore.getState().submit(client, CTX);

    const s = useAiQueryStore.getState();
    expect(s.status).toBe('success');
    expect(s.results.map((r) => r.id)).toEqual(['a', 'b']);
    expect(s.errorMessage).toBeNull();
    expect(s.hasSearched).toBe(true);
  });

  it('ne soumet rien pour une requête vide', async () => {
    let called = 0;
    const client: SemanticQueryClient = {
      ask: async () => {
        called += 1;
        return [];
      },
    };
    useAiQueryStore.getState().setQuery('   ');

    await useAiQueryStore.getState().submit(client, CTX);

    expect(called).toBe(0);
    expect(useAiQueryStore.getState().status).toBe('idle');
  });

  it('conserve la requête et publie un message FR en cas d’erreur (Req. 16.6)', async () => {
    const client: SemanticQueryClient = {
      ask: async () => {
        throw new SemanticQueryError('unavailable', 'indispo');
      },
    };
    useAiQueryStore.getState().setQuery('stock du magasin ?');

    await useAiQueryStore.getState().submit(client, CTX);

    const s = useAiQueryStore.getState();
    expect(s.status).toBe('error');
    expect(s.errorMessage).not.toBeNull();
    // La requête est conservée : réessai sans ressaisie.
    expect(s.query).toBe('stock du magasin ?');
  });

  it('réessaie avec la requête conservée, sans ressaisie (Req. 16.6)', async () => {
    let attempt = 0;
    const queriesSeen: string[] = [];
    const client: SemanticQueryClient = {
      ask: async (_ctx, query) => {
        attempt += 1;
        queriesSeen.push(query);
        if (attempt === 1) {
          throw new SemanticQueryError('timeout', 'lent');
        }
        return [res('ok')];
      },
    };
    useAiQueryStore.getState().setQuery('combien de clients ?');

    // 1er essai : échoue, requête conservée.
    await useAiQueryStore.getState().submit(client, CTX);
    expect(useAiQueryStore.getState().status).toBe('error');

    // Réessai : aucune ressaisie, la requête de l'état est réutilisée telle quelle.
    await useAiQueryStore.getState().submit(client, CTX);

    const s = useAiQueryStore.getState();
    expect(s.status).toBe('success');
    expect(s.results.map((r) => r.id)).toEqual(['ok']);
    expect(queriesSeen).toEqual(['combien de clients ?', 'combien de clients ?']);
  });
});
