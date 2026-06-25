/**
 * Store Zustand de l'écran de requête IA (état UI, couche présentation).
 *
 * Rôle :
 *   - Conserver le texte de la requête, le statut, les résultats et l'éventuel message d'erreur.
 *   - Présenter une **liste continue unique** de résultats (Req. 16.4) : aucun regroupement ni
 *     libellé de source n'est conservé ici (le modèle `RagResult` n'expose pas de source).
 *   - Sur indisponibilité/expiration (Req. 16.6) : publier un message d'erreur FR **en conservant
 *     la requête saisie**, afin de permettre un réessai **sans ressaisie** (`submit` réutilise la
 *     requête déjà présente dans l'état).
 *   - Déléguer l'I/O réseau au `SemanticQueryClient` (injecté à l'appel) : aucune dépendance
 *     réseau n'est codée en dur dans le store, ce qui le rend testable avec un client simulé.
 *
 * Le choix de la source RAG n'est jamais exposé ni manipulé ici : il est délégué au backend par
 * le client (Req. 16.3).
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 16.1, 16.3, 16.4, 16.5, 16.6, 16.7
 */
import { create } from 'zustand';
import type { TenantContext } from '../../data/repository';
import {
  SemanticQueryError,
  SEMANTIC_QUERY_TIMEOUT_MESSAGE_FR,
  SEMANTIC_QUERY_UNAVAILABLE_MESSAGE_FR,
  type RagResult,
  type SemanticQueryClient,
} from '../../data/semantic-query-client';

/** Statut courant de la requête IA (indicateur affichable < 10 s — Req. 16.5). */
export type AiQueryStatus = 'idle' | 'loading' | 'success' | 'error';

export interface AiQueryState {
  /** Texte de la requête (conservé sur erreur pour réessai sans ressaisie — Req. 16.6). */
  readonly query: string;
  readonly status: AiQueryStatus;
  /** Liste continue unique des résultats (Req. 16.4). */
  readonly results: readonly RagResult[];
  /** Message d'erreur FR (Req. 16.6), ou `null`. */
  readonly errorMessage: string | null;
  /** `true` dès qu'une recherche a été soumise (pour distinguer « aucun résultat » de l'état initial). */
  readonly hasSearched: boolean;

  /** Met à jour le texte de la requête. */
  readonly setQuery: (query: string) => void;
  /**
   * Soumet la requête courante via le client (source déléguée au backend — Req. 16.3).
   * Réutilise la requête déjà présente dans l'état : un réessai après erreur ne nécessite
   * aucune ressaisie (Req. 16.6).
   */
  readonly submit: (client: SemanticQueryClient, ctx: TenantContext) => Promise<void>;
  /** Réinitialise complètement l'état de la requête IA. */
  readonly reset: () => void;
}

const INITIAL = {
  query: '',
  status: 'idle' as AiQueryStatus,
  results: [] as readonly RagResult[],
  errorMessage: null as string | null,
  hasSearched: false,
};

/** Traduit une erreur de requête IA en message FR affichable (Req. 16.6). */
function messageForError(error: unknown): string {
  if (error instanceof SemanticQueryError) {
    return error.reason === 'timeout'
      ? SEMANTIC_QUERY_TIMEOUT_MESSAGE_FR
      : SEMANTIC_QUERY_UNAVAILABLE_MESSAGE_FR;
  }
  return SEMANTIC_QUERY_UNAVAILABLE_MESSAGE_FR;
}

export const useAiQueryStore = create<AiQueryState>((set, get) => ({
  ...INITIAL,

  setQuery: (query) => set({ query }),

  submit: async (client, ctx) => {
    const query = get().query.trim();
    // Requête vide : aucune soumission (rien à demander au Routeur_Semantique).
    if (query.length === 0) {
      return;
    }

    // Statut « en cours » : indicateur de progression non bloquant.
    set({ status: 'loading', errorMessage: null });

    try {
      const results = await client.ask(ctx, query);
      set({ status: 'success', results, errorMessage: null, hasSearched: true });
    } catch (error) {
      // Conserver la requête saisie pour permettre un réessai sans ressaisie (Req. 16.6).
      set({
        status: 'error',
        results: [],
        errorMessage: messageForError(error),
        hasSearched: true,
      });
    }
  },

  reset: () => set({ ...INITIAL }),
}));
