import { Injectable } from '@nestjs/common';

import { AiScope } from './ai-scope';
import { classifyRagSource, RagSource } from './rag-source-classifier';
import { RagStructuredService } from './rag-structured.service';
import { RagVectorService } from './rag-vector.service';

/**
 * Routeur_Semantique — composant Backend décidant **seul** de la source RAG d'une Requete_IA et
 * produisant la Reponse_IA en français (R12).
 *
 * Responsabilités :
 *  - Classer la Requete_IA et choisir la source (`VECTORIEL` / `STRUCTUREL` / `INDETERMINE`) sans
 *    aucune indication de source fournie par le Commercant (R12.1).
 *  - Appliquer TOUJOURS le Cloisonnement : l'`AiScope` résolu (tenant + Boutique_Active) est
 *    transmis tel quel à la source choisie, quelle qu'elle soit (R12.2, R12.5). Le routeur ne
 *    lit ni ne dérive jamais le `tenant_id`/`store_id` depuis une entrée client.
 *  - Retourner la Reponse_IA en français via la source sélectionnée (R12.3).
 *  - Si aucune source n'est déterminable → message FR « question non interprétée » (R12.4).
 *
 * Totalité (Property 16) : `route` ne lève jamais. La classification est totale et toute
 * défaillance imprévue d'une source est rabattue sur le message FR d'indétermination — l'assistant
 * reste donc utilisable et ne révèle jamais la mécanique interne (aucune source exposée).
 */

/**
 * Reponse_IA renvoyée par le Routeur_Semantique. Volontairement **sans indication de source**
 * (R11.3, R12) : ni le type de RAG employé, ni les identifiants de chunks ne sont exposés au
 * Commercant — uniquement le texte de la réponse en français.
 */
export interface ReponseIA {
  /** Texte de la Reponse_IA en français. */
  readonly answer: string;
}

/** Message FR renvoyé lorsque la source ne peut pas être déterminée (R12.4). */
export const FR_QUESTION_NON_INTERPRETEE =
  "Désolé, je n'ai pas pu interpréter votre question. Reformulez-la, par exemple en précisant " +
  'vos ventes, vos dépenses, votre stock, ou un document de votre commerce.';

@Injectable()
export class RouteurSemantique {
  constructor(
    private readonly vector: RagVectorService,
    private readonly structured: RagStructuredService,
  ) {}

  /**
   * Achemine une Requete_IA vers la source RAG décidée par le routeur, toujours sous Cloisonnement.
   *
   * @param scope    Périmètre de Cloisonnement résolu (tenant + Boutique_Active). Toujours appliqué.
   * @param question Requete_IA en langage naturel (vocale transcrite ou texte).
   * @param actorId  Auteur de la requête (audit du RAG_Structurel). Issu du JWT (`AuthUser.sub`).
   */
  async route(
    scope: AiScope,
    question: string,
    actorId?: string,
  ): Promise<ReponseIA> {
    const source = classifyRagSource(question);

    try {
      switch (source) {
        case RagSource.VECTORIEL: {
          const answer = await this.vector.ask(scope, question);
          return { answer: answer.answer };
        }
        case RagSource.STRUCTUREL: {
          const answer = await this.structured.ask(scope, question, actorId);
          return { answer: answer.answer };
        }
        case RagSource.INDETERMINE:
        default:
          return { answer: FR_QUESTION_NON_INTERPRETEE };
      }
    } catch {
      // Totalité fail-closed : aucune fuite, message FR neutre, l'assistant reste utilisable.
      return { answer: FR_QUESTION_NON_INTERPRETEE };
    }
  }
}
