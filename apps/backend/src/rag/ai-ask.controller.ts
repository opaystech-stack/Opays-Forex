import { Body, Controller, Post, UseGuards } from '@nestjs/common';

import { CurrentUser } from '../common/auth/decorators';
import { AuthUser } from '../common/auth/roles.enum';
import { RequiresFeature } from '../subscriptions/feature.decorator';
import { AiScope } from './ai-scope';
import { CloisonnementGuard, CurrentScope } from './cloisonnement.guard';
import { AiAskDto } from './dto/ai-ask.dto';
import { ReponseIA, RouteurSemantique } from './routeur-semantique.service';

/**
 * `AiAskController` — point d'entrée unique de l'assistant (R11, R12).
 *
 * Expose `POST /ai/ask` : la Barre_Recherche_Unique et le Bouton_Micro transmettent la Requete_IA
 * **sans indication de source** (R11.3). Le Routeur_Semantique choisit seul le RAG_Vectoriel ou le
 * RAG_Structurel et renvoie une `ReponseIA` en français, source non révélée (R12).
 *
 * Chaîne de gardes (identique au `RagController`) : `JwtAuthGuard` (global) → `RolesGuard` (global)
 * → `FeatureGuard` (global, `@RequiresFeature('ai_assistant')`) → `CloisonnementGuard` (résout et
 * attache l'`AiScope`) → handler. Le handler reçoit le scope déjà cloisonné via `@CurrentScope()`
 * et ne lit jamais le `tenant_id`/`store_id` depuis le corps de la requête.
 */
@Controller('ai')
@UseGuards(CloisonnementGuard)
export class AiAskController {
  constructor(private readonly routeur: RouteurSemantique) {}

  /**
   * Requete_IA unifiée : le Routeur_Semantique applique toujours l'`AiScope` et décide seul de la
   * source. Réponse en français, sans indication de source (R12.2, R12.3, R12.5).
   */
  @Post('ask')
  @RequiresFeature('ai_assistant')
  ask(
    @CurrentUser() user: AuthUser,
    @CurrentScope() scope: AiScope,
    @Body() dto: AiAskDto,
  ): Promise<ReponseIA> {
    return this.routeur.route(scope, dto.question, user.sub);
  }
}
