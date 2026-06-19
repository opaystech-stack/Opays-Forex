import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Public, Roles, TenantId } from '../common/auth/decorators';
import { Role } from '../common/auth/roles.enum';
import { RequiresFeature } from '../subscriptions/feature.decorator';
import { ProductsService } from '../products/products.service';
import { ApiKeyGuard } from './api-key.guard';
import { ApiKeysService } from './api-keys.service';
import { CreateApiKeyDto } from './dto/api-key.dto';

/** Gestion des clés d'API par le commerçant (authentification JWT). */
@Controller('api-keys')
@RequiresFeature('public_api')
export class ApiKeysController {
  constructor(private readonly apiKeys: ApiKeysService) {}

  @Post()
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE)
  create(@TenantId() tenantId: string, @Body() dto: CreateApiKeyDto) {
    return this.apiKeys.create(tenantId, dto);
  }

  @Get()
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE)
  list(@TenantId() tenantId: string) {
    return this.apiKeys.list(tenantId);
  }

  @Post(':id/revoke')
  @HttpCode(200)
  @Roles(Role.PROPRIETAIRE, Role.GESTIONNAIRE)
  revoke(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.apiKeys.revoke(tenantId, id);
  }
}

/** API publique « machine » sécurisée par clé d'API (pas de JWT). */
@Public()
@UseGuards(ApiKeyGuard)
@Controller('api/v1')
export class PublicApiController {
  constructor(private readonly products: ProductsService) {}

  @Get('products')
  listProducts(@TenantId() tenantId: string) {
    return this.products.findAll(tenantId);
  }
}
