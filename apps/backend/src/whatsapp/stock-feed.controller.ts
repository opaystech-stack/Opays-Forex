import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { AuthUser, Role } from '../common/auth/roles.enum';
import { ConfirmStockFeedDto } from './dto/confirm-stock-feed.dto';
import { StockFeedConfirmationService } from './stock-feed-confirmation.service';

/**
 * `StockFeedController` — ouverture et confirmation d'un Brouillon_Alimentation via
 * Lien_Confirmation (R14.4, R14.5).
 *
 * Authentifié (JWT global) : seul un Commercant connecté du même Tenant peut consulter ou
 * confirmer. Le `token` du Lien_Confirmation est un paramètre d'URL opaque ; il n'est jamais
 * journalisé. Cloisonnement : le service refuse tout token hors Tenant.
 */
@Controller('stock-feed')
export class StockFeedController {
  constructor(private readonly confirmations: StockFeedConfirmationService) {}

  /** Récapitulatif du Brouillon_Alimentation associé au lien (R14.4, ouverture). */
  @Get('confirm/:token')
  getDraft(@CurrentUser() user: AuthUser, @Param('token') token: string) {
    return this.confirmations.getDraftByToken(token, user);
  }

  /**
   * Confirme l'entrée en stock (R14.4) — usage unique (R14.5). Réservé aux rôles d'entrepôt ;
   * le service revérifie le Tenant et le rôle (défense en profondeur).
   *
   * Corps OPTIONNEL `ConfirmStockFeedDto` : résolutions rattachant chaque Article_Extrait à un
   * produit du Catalogue (`productId`) et précisant son `unitCostMinor` (Money). Appliquées AVANT
   * le commit atomique à usage unique. Un brouillon déjà résolu se confirme sans payload.
   */
  @Post('confirm/:token')
  @HttpCode(200)
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.MAGASINIER)
  confirm(
    @CurrentUser() user: AuthUser,
    @Param('token') token: string,
    @Body() body: ConfirmStockFeedDto,
  ) {
    return this.confirmations.confirm(token, user, body?.resolutions);
  }
}
