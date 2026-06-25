import { Inject, Injectable } from '@nestjs/common';

import {
  LLM_PROVIDER,
  LlmProvider,
  VECTOR_STORE_PROVIDER,
  VectorMatch,
  VectorStoreProvider,
} from '../ai/intelligence-providers';
import { AiScope, queryStoreIds } from './ai-scope';
import { DefaultPromptSanitizer } from './prompt-sanitizer';
import {
  AiAnswer,
  DefaultResponseLeakGuard,
  ScopedId,
} from './response-leak.guard';

/**
 * RagVectorService — recherche sémantique cloisonnée sur les Document_Entreprise (R3, R5, R7, R15).
 *
 * Pipeline (design §B2, « Pipeline de recherche sémantique ») :
 *   1. Neutraliser la Requete_IA via `PromptSanitizer` (contenu = donnée, jamais instruction —
 *      R15.1).
 *   2. Produire l'Embedding de la question neutralisée via `LlmProvider.embed` (R3.1, R7.3).
 *   3. `similaritySearch` sur le Magasin_Vectoriel **strictement filtré** par l'`AiScope`
 *      (`tenant_id == scope.tenantId` ET `store_id ∈ queryStoreIds(scope)`) — R3.1, R3.3, R5.1,
 *      R5.2, R15.2.
 *   4. Si aucun Chunk pertinent → Reponse_IA FR « aucune information correspondante » (R3.4),
 *      sans appeler le LLM.
 *   5. Sinon, génération de la Reponse_IA FR via `LlmProvider.generate`, le contexte se limitant
 *      aux Chunks cloisonnés récupérés (R3.2, R15.2).
 *   6. Garde anti-fuite `ResponseLeakGuard.enforce` **avant** de répondre : toute réponse
 *      référençant un `tenant_id`/`store_id` hors périmètre est supprimée (R3.6, R15.3).
 *
 * CLOISONNEMENT #1 (invariant transversal) : aucun Chunk d'un autre tenant/store ne peut atteindre
 * le `LlmProvider`. Le filtre est appliqué côté `VectorStoreProvider.similaritySearch` (qui ne
 * reçoit que `scope.tenantId` + les boutiques interrogées) ; la garde anti-fuite constitue une
 * seconde barrière fail-closed sur la sortie.
 *
 * @Injectable : câblé par DI lors de l'intégration (tâches 6.8/11.1). Les tests l'instancient
 * directement avec des mocks de providers.
 */

/** Nombre maximal de Chunks récupérés pour alimenter le contexte du LLM. */
export const DEFAULT_TOP_K = 5;

/**
 * Reponse_IA FR renvoyée lorsqu'aucun Chunk pertinent n'est trouvé dans le périmètre (R3.4).
 * Ne révèle aucune donnée et n'appelle pas le Service_LLM.
 */
export const NO_INFORMATION_MESSAGE =
  "Aucune information correspondante n'est disponible dans vos documents.";

@Injectable()
export class RagVectorService {
  constructor(
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
    @Inject(VECTOR_STORE_PROVIDER)
    private readonly vectorStore: VectorStoreProvider,
    private readonly sanitizer: DefaultPromptSanitizer,
    private readonly leakGuard: DefaultResponseLeakGuard,
  ) {}

  /**
   * Répond à une Requete_IA documentaire en restant strictement cloisonnée au périmètre `scope`.
   */
  async ask(scope: AiScope, question: string): Promise<AiAnswer> {
    // 1. Neutralisation anti-injection : la question est une donnée non fiable (R15.1).
    const neutralized = this.sanitizer.neutralize(question);

    // 2. Embedding de la question neutralisée (R3.1, R7.3).
    const embedResult = await this.llm.embed([neutralized]);
    const embedding = embedResult.vectors[0] ?? [];

    // 3. Recherche par similarité STRICTEMENT cloisonnée (R3.3, R5.1, R5.2, R15.2).
    const matches = await this.vectorStore.similaritySearch({
      tenantId: scope.tenantId,
      storeIds: queryStoreIds(scope),
      embedding,
      topK: DEFAULT_TOP_K,
    });

    // 4. Aucun Chunk pertinent → réponse FR « aucune information », sans appel au LLM (R3.4).
    if (matches.length === 0) {
      return {
        answer: NO_INFORMATION_MESSAGE,
        sources: [],
        empty: true,
      };
    }

    // 5. Génération FR à partir du seul contexte cloisonné récupéré (R3.2, R15.2).
    const context = matches.map((match) => match.chunkText);
    const generated = await this.llm.generate({
      prompt: neutralized,
      context,
      language: 'fr',
    });

    const answer: AiAnswer = {
      answer: generated.text,
      sources: matches.map((match) => match.id),
      empty: false,
    };

    // 6. Garde anti-fuite fail-closed AVANT de répondre (R3.6, R15.3).
    const retrievedIds: ScopedId[] = matches.map(
      (match: VectorMatch): ScopedId => ({
        tenantId: match.tenantId,
        storeId: match.storeId,
        id: match.id,
      }),
    );
    return this.leakGuard.enforce(scope, answer, retrievedIds);
  }
}
