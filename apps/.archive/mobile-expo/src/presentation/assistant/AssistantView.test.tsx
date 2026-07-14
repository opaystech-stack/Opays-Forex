/**
 * Tests de composant — écran de requête IA à barre/micro unique (tâche 16.1).
 *
 * Vérifient le comportement observable de l'écran présentationnel :
 *   - EXACTEMENT une barre de recherche et un micro unique, sans sélecteur de source (Req. 16.1, 16.2) ;
 *   - une soumission affiche les résultats dans une liste continue unique (Req. 16.4) ;
 *   - une erreur affiche un message FR + un bouton « Réessayer », la requête restant saisie (Req. 16.6).
 *
 * Feature: mobile-expo-rewrite
 */
import { describe, it, expect, beforeEach } from '@jest/globals';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { TextInput } from 'react-native';
import { AssistantView } from './AssistantView';
import { useAiQueryStore } from '../stores/ai-query-store';
import {
  SemanticQueryError,
  type RagResult,
  type SemanticQueryClient,
} from '../../data/semantic-query-client';
import type { TenantContext } from '../../data/repository';

const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };

function res(id: string): RagResult {
  return { id, title: `Titre ${id}`, snippet: `Extrait ${id}`, tenantId: 'boss-1', storeId: 'store-1' };
}

beforeEach(() => {
  useAiQueryStore.getState().reset();
});

describe('AssistantView — barre/micro unique (Req. 16.1, 16.2)', () => {
  it('présente exactement une barre de recherche et un micro unique, sans sélecteur de source', () => {
    const client: SemanticQueryClient = { ask: async () => [] };
    const view = render(<AssistantView client={client} context={CTX} />);

    // Un seul champ de saisie (barre de recherche unique).
    expect(view.UNSAFE_getAllByType(TextInput)).toHaveLength(1);
    expect(view.getByTestId('ai-search-bar')).toBeTruthy();
    // Un micro unique.
    expect(view.getByTestId('ai-mic-button')).toBeTruthy();
    // Aucun sélecteur de source.
    expect(view.queryByTestId('ai-source-selector')).toBeNull();
  });

  it('affiche les résultats dans une liste continue unique après soumission (Req. 16.4)', async () => {
    const client: SemanticQueryClient = { ask: async () => [res('a'), res('b')] };
    const view = render(<AssistantView client={client} context={CTX} />);

    fireEvent.changeText(view.getByTestId('ai-search-bar'), 'ventes du jour ?');
    fireEvent.press(view.getByTestId('ai-search-submit'));

    await waitFor(() => {
      expect(view.getByText('Titre a')).toBeTruthy();
      expect(view.getByText('Titre b')).toBeTruthy();
    });
  });

  it('affiche un message d’erreur FR + « Réessayer » en conservant la requête (Req. 16.6)', async () => {
    const client: SemanticQueryClient = {
      ask: async () => {
        throw new SemanticQueryError('unavailable', 'indispo');
      },
    };
    const view = render(<AssistantView client={client} context={CTX} />);

    fireEvent.changeText(view.getByTestId('ai-search-bar'), 'stock ?');
    fireEvent.press(view.getByTestId('ai-search-submit'));

    await waitFor(() => {
      expect(view.getByTestId('ai-error')).toBeTruthy();
      expect(view.getByTestId('ai-retry')).toBeTruthy();
    });
    // La requête reste saisie (réessai sans ressaisie).
    expect(useAiQueryStore.getState().query).toBe('stock ?');
  });
});
