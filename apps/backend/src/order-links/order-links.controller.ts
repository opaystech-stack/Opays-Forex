import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Public, Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { CreateOrderLinkDto, PublicOrderDto } from './dto/order-link.dto';
import { OrderLinksService } from './order-links.service';

/** Routes protégées (commerçant) de gestion des liens de commande. */
@Controller('stores/order-links')
export class OrderLinksController {
  constructor(private readonly orderLinks: OrderLinksService) {}

  @Post()
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE, Role.COMMERCIAL)
  create(@TenantId() tenantId: string, @Body() dto: CreateOrderLinkDto) {
    return this.orderLinks.create(tenantId, dto);
  }

  @Get()
  listMine(@TenantId() tenantId: string) {
    return this.orderLinks.listMine(tenantId);
  }
}

/** Routes PUBLIQUES (sans authentification) pour le formulaire de commande du client final. */
@Controller('public')
export class PublicOrdersController {
  constructor(private readonly orderLinks: OrderLinksService) {}

  @Public()
  @Get('order-links/:linkId')
  getLink(@Param('linkId') linkId: string) {
    return this.orderLinks.getPublic(linkId);
  }

  @Public()
  @Post('orders/:linkId')
  @HttpCode(201)
  submit(@Param('linkId') linkId: string, @Body() dto: PublicOrderDto) {
    return this.orderLinks.submitOrder(linkId, dto);
  }
}
