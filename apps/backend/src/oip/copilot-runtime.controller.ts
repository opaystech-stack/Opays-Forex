import { All, Controller, Logger, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CopilotRuntime, copilotRuntimeNestEndpoint } from '@copilotkit/runtime';
import type { Action, Parameter } from '@copilotkit/shared';
import { Public } from '../common/auth/decorators';
import { ExecutionService } from './execute.service';
import { OipLlmRouterService } from './oip-llm-router.service';
import { OipCopilotAdapter } from './copilot-oip-adapter';
import { COMMON_SKILLS, OipSkill } from './skills/catalog';

/**
 * `CopilotRuntimeController` — Gateway CopilotKit du Dashboard Web OpaysBiz.
 *
 * Expose `POST /api/copilot/runtime` (endpoint GraphQL de CopilotKit) consommé
 * par le widget `<CopilotKit runtimeUrl="/api/copilot/runtime">` côté Next.js.
 *
 * - Inférence : `OipCopilotAdapter` réutilise `OipLlmRouterService` (cascade
 *   DeepSeek → OpenRouter → Ollama → repli local) comme modèle du runtime.
 * - Actions : les compétences (Skills) du catalogue OIP sont enregistrées comme
 *   actions du `CopilotRuntime`. Chaque action route vers `ExecutionService`
 *   (dispatcher ADR-012), strictement cloisonné par `actorId` (tenant).
 *
 * Sécurité : route `@Public()` (le frontend n'envoie pas de JWT classique au
 * endpoint GraphQL CopilotKit ; l'`actorId`/tenant est transmis en argument
 * d'action et validé serveur par le dispatcher). Le endpoint est monté sous
 * `/api/copilot/runtime` — hors des routes JWT applicatives.
 */
@Controller()
export class CopilotRuntimeController {
  private readonly logger = new Logger(CopilotRuntimeController.name);

  private readonly runtime: CopilotRuntime<any>;

  private readonly adapter: OipCopilotAdapter;

  constructor(
    private readonly router: OipLlmRouterService,
    private readonly execution: ExecutionService,
  ) {
    this.adapter = new OipCopilotAdapter(this.router, COMMON_SKILLS);
    this.runtime = new CopilotRuntime({
      actions: () => this.buildActions(),
    });
  }

  /**
   * Endpoint GraphQL CopilotKit (`GET`/`POST`). CopilotKit gère lui-même la
   * négociation ; on délègue toute la requête à `copilotRuntimeNestEndpoint`.
   */
  @All('api/copilot/runtime')
  @Public()
  async runtimeHandler(@Req() req: Request, @Res() res: Response): Promise<void> {
    const handler = copilotRuntimeNestEndpoint({
      runtime: this.runtime,
      serviceAdapter: this.adapter,
      endpoint: '/api/copilot/runtime',
    });
    return handler(req, res) as Promise<void>;
  }

  /**
   * Construit la liste des actions CopilotKit à partir du catalogue de Skills.
   * Chaque action mappe la Skill vers `ExecutionService.execute` (entité +
   * opération dérivées du SDK de la Skill), cloisonnée par `actorId`.
   */
  private buildActions(): Action<Parameter[]>[] {
    return COMMON_SKILLS.map((skill) => {
      const { entity, operation } = mapSkillToEntityOperation(skill);
      const parameters: Parameter[] = [
        {
          name: 'actorId',
          type: 'string',
          description: 'Identifiant du tenant (marchand) pour lequel agir.',
          required: true,
        },
        ...skill.params.map((p) => ({
          name: p.name,
          type: p.type,
          description: p.description ?? p.name,
          required: p.required,
        })),
      ];

      return {
        name: skill.id.replace(/\./g, '_'),
        description: `${skill.intent} — ${skill.description}`,
        parameters,
        handler: async (args: Record<string, unknown>) => {
          const { actorId, ...payload } = args ?? {};
          const result = await this.execution.execute({
            entity,
            operation,
            payload: payload as Record<string, unknown>,
            actorId: typeof actorId === 'string' ? actorId : undefined,
          });
          return result;
        },
      } as Action<Parameter[]>;
    });
  }
}

/**
 * Mappe une Skill (SDK) vers le couple (entity, operation) du manifeste ADR-012
 * consommé par `ExecutionService`. Aligné sur `execute.service.ts`.
 */
function mapSkillToEntityOperation(skill: OipSkill): {
  entity: string;
  operation: string;
} {
  switch (skill.sdk) {
    case 'creerVente':
      return { entity: 'sale', operation: 'create' };
    case 'creerFacture':
      return { entity: 'invoice', operation: 'create' };
    case 'enregistrerMouvement':
      return { entity: 'stock', operation: 'create_movement' };
    case 'getStock':
      return { entity: 'stock', operation: 'read' };
    case 'listCustomers':
      return { entity: 'customer', operation: 'read' };
    case 'listProducts':
      return { entity: 'product', operation: 'read' };
    case 'autoBulkBreak':
      return { entity: 'stock', operation: 'create_movement' };
    default:
      return { entity: 'unknown', operation: 'unknown' };
  }
}
