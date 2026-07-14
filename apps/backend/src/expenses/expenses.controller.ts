import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';

import { CurrentUser, Roles } from '../common/auth/decorators';
import { AuthUser, Role } from '../common/auth/roles.enum';
import { AiScope } from '../rag/ai-scope';
import { CloisonnementGuard, CurrentScope } from '../rag/cloisonnement.guard';
import { ExpensesService } from './expenses.service';
import { CreateExpenseDto } from './dto/create-expense.dto';

/**
 * `ExpensesController` — lecture cloisonnée des Depense (design §B1, R1.6).
 *
 * Chaîne de gardes : `JwtAuthGuard` (global) → `RolesGuard` (global, `@Roles`) →
 * `FeatureGuard` (global) → `CloisonnementGuard` (contrôleur, résout et attache l'`AiScope`).
 * Le handler reçoit le scope déjà cloisonné via `@CurrentScope()` et ne lit jamais le
 * `tenant_id`/`store_id` depuis une entrée client : double cloisonnement
 * `(tenant_id == Boss_ID) AND (store_id == active_store_id)`.
 *
 * Le Super Admin (équipe OpaysBiz) est volontairement exclu des données financières du Tenant.
 * La réception des Depense se fait via `/sync/push` ; la saisie desktop via `POST /expenses`.
 */
@Controller('expenses')
@UseGuards(CloisonnementGuard)
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  /** Crée une Depense saisie depuis le bureau (desktop). storeId explicite dans le corps. */
  @Post()
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.COMPTABLE)
  create(
    @CurrentScope() scope: AiScope,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateExpenseDto,
  ) {
    return this.expenses.createDesktop(scope, user.sub, {
      storeId: dto.storeId,
      amountMinor: dto.amountMinor,
      currency: dto.currency,
      category: dto.category,
      description: dto.description ?? null,
    });
  }

  /** Liste les Depense du périmètre cloisonné (Boutique_Active, ou consolidé pour le Patron). */
  @Get()
  @Roles(
    Role.PROPRIETAIRE,
    Role.GESTIONNAIRE,
    Role.COMPTABLE,
    Role.CAISSIER,
    Role.COMMERCIAL,
  )
  findAll(@CurrentScope() scope: AiScope) {
    return this.expenses.list(scope);
  }

  /**
   * Valide une Depense (R8.3). Réservé au Comptable : la validation est consignée dans le
   * Journal_Audit immuable avec l'identité du Comptable (`actorId`), l'identifiant de la Depense
   * (`targetId`) et l'horodatage serveur. Le `CloisonnementGuard` garantit que la Depense
   * appartient au périmètre autorisé du Comptable.
   */
  @Post(':id/validate')
  @Roles(Role.COMPTABLE)
  validate(
    @CurrentScope() scope: AiScope,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.expenses.validate(scope, user.sub, id);
  }
}
