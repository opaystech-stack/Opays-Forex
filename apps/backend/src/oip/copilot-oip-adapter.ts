import { Logger } from '@nestjs/common';
import { randomId, randomUUID } from '@copilotkit/shared';
import type {
  CopilotServiceAdapter,
  CopilotRuntimeChatCompletionRequest,
  CopilotRuntimeChatCompletionResponse,
} from '@copilotkit/runtime';
import { OipLlmRouterService } from './oip-llm-router.service';
import type { OipSkill } from './skills/catalog';

/**
 * `OipCopilotAdapter` — pont entre le runtime CopilotKit et notre routeur LLM
 * hybride OIP (`OipLlmRouterService`).
 *
 * CopilotKit délègue l'inférence au `process()` de cet adaptateur ; on réutilise
 * la cascade de disponibilité OIP (DeepSeek → OpenRouter → Ollama → repli local)
 * plutôt qu'un provider CopilotKit natif. La réponse est diffusée en un seul
 * message texte via l'`eventSource` (contrat CopilotKit).
 *
 * Sécurité :
 *  - aucune clé n'est journalisée (déléguée au routeur, qui les masque) ;
 *  - en mode 100% local sans provider, on renvoie un message de repli lisible
 *    plutôt que de lever (le widget reste fonctionnel hors-ligne).
 */
export class OipCopilotAdapter implements CopilotServiceAdapter {
  public readonly provider = 'oip-llm-router';

  private readonly logger = new Logger(OipCopilotAdapter.name);

  constructor(
    private readonly router: OipLlmRouterService,
    private readonly skills: OipSkill[],
  ) {}

  async process(
    request: CopilotRuntimeChatCompletionRequest,
  ): Promise<CopilotRuntimeChatCompletionResponse> {
    const { messages, eventSource } = request;

    // Dernier message texte du marchand.
    const textMessages = messages.filter((m) => m.isTextMessage()) as Array<{
      content: string;
    }>;
    const userText = textMessages.length
      ? textMessages[textMessages.length - 1].content
      : '';

    const catalog = this.skills
      .map((s) => `- ${s.id} : ${s.intent} (${s.description})`)
      .join('\n');
    const system = [
      'Tu es le Copilot IA d\'OpaysBiz, assistant du marchand francophone (Afrique de l\'Ouest).',
      'Réponds de façon concise et actionnable. Compétences disponibles :',
      catalog,
      "Si l'utilisateur veut exécuter une action métier (vente, stock, facture, clients),",
      'explique brièvement quelle compétence répond à son besoin.',
    ].join('\n');

    let answer: string;
    try {
      answer = await this.router.complete(system, userText || 'Bonjour');
    } catch (err) {
      // Repli 100% local (aucun provider LLM configuré) : réponse déterministe.
      this.logger.warn(
        `Routeur LLM indisponible (${(err as Error).message}) — repli local.`,
      );
      answer =
        'Copilot IA en mode local : aucun fournisseur LLM configuré. ' +
        'Vous pouvez néanmoins utiliser les actions rapides (stock, ventes, clients).';
    }

    eventSource.stream(async (eventStream$) => {
      const messageId = randomId();
      eventStream$.sendTextMessageStart({ messageId });
      eventStream$.sendTextMessageContent({ messageId, content: answer });
      eventStream$.sendTextMessageEnd({ messageId });
      eventStream$.complete();
    });

    return { threadId: request.threadId || randomUUID() };
  }
}
