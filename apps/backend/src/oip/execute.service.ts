import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TenantEntity } from '../auth/tenant.entity';
import { CustomersService } from '../customers/customers.service';
import { CreateCustomerDto } from '../customers/dto/create-customer.dto';
import { InvoicesService } from '../invoices/invoices.service';
import { CreateInvoiceDto } from '../invoices/dto/create-invoice.dto';
import { CreateMovementDto } from '../stock/dto/create-movement.dto';
import { StockService } from '../stock/stock.service';
import { ManifestService } from './manifest.service';
import { MANIFEST_ENTITIES } from './entities/manifest.entities';
import type { ExecuteDto } from './execute.dto';

/**
 * Résultat normalisé d'une exécution dispatcher (ADR-012 §3).
 *
 * Miroir du contrat `OipPublicRuntimeApi` (HqConnector OIP) :
 * `{ status: 'completed' | 'rejected', result?, error? }`.
 */
export interface ExecutionResult {
  status: 'completed' | 'rejected';
  result?: unknown;
  error?: { code: string; message: string };
}

/**
 * `ExecutionService` — routeur sémantique OIP (ADR-012 §3).
 *
 * Reçoit `{ entity, operation, payload, actorId }` et :
 *  1. vérifie que `(entity, operation)` est DÉCLARÉ dans le Manifeste (garde-fou
 *     ADR-012 §5 : aucune opération non déclarée, donc pas de `delete` invoice) ;
 *  2. vérifie l'habilitation de l'acteur (`actorRole` vs `roles` du manifeste) ;
 *  3. vérifie que `actorId` est un tenant réel et actif (cloisonnement niveau 1) ;
 *  4. route vers le service NestJS existant via une table de dispatch explicite.
 *
 * Aucune logique métier ici : on forwarde au service réel (InvoicesService,
 * StockService, CustomersService…). Le produit reste le seul décisionnaire de
 * l'écriture en base.
 */
@Injectable()
export class ExecutionService {
  constructor(
    private readonly manifest: ManifestService,
    private readonly invoices: InvoicesService,
    private readonly stock: StockService,
    private readonly customers: CustomersService,
    @InjectRepository(TenantEntity)
    private readonly tenants: Repository<TenantEntity>,
  ) {}

  async execute(dto: ExecuteDto): Promise<ExecutionResult> {
    const { entity, operation, actorId } = dto;

    // 1. Existence dans le Manifeste (garde-fou ADR-012 §5).
    const manifest = this.manifest.buildManifest();
    const entityDef = manifest.entities[entity];
    if (!entityDef) {
      return this.reject('UNKNOWN_ENTITY', `Entité « ${entity} » non déclarée dans le manifeste`);
    }
    const opDef = entityDef.operations[operation];
    if (!opDef) {
      return this.reject(
        'UNKNOWN_OPERATION',
        `Opération « ${operation} » non déclarée pour l'entité « ${entity} »`,
      );
    }

    // 2. Habilitation de l'acteur (si OIP fournit un rôle).
    if (dto.actorRole && !opDef.roles.includes(dto.actorRole)) {
      return this.reject(
        'FORBIDDEN_ROLE',
        `Rôle « ${dto.actorRole} » non autorisé pour ${entity}.${operation}`,
      );
    }

    // 3. Cloisonnement niveau 1 : le tenant doit exister et être actif.
    if (!actorId) {
      return this.reject('MISSING_ACTOR', 'actorId (tenantId) requis pour l’exécution');
    }
    const tenant = await this.tenants.findOne({ where: { id: actorId } });
    if (!tenant) {
      return this.reject('UNKNOWN_TENANT', `Tenant introuvable: ${actorId}`);
    }
    if (tenant.status !== 'ACTIVE') {
      return this.reject('TENANT_SUSPENDED', `Tenant suspendu: ${actorId}`);
    }

    // 4. Routage vers le service réel.
    try {
      const result = await this.dispatch(entity, operation, actorId, dto.payload);
      return { status: 'completed', result };
    } catch (err) {
      return this.fromError(err);
    }
  }

  /** Table de dispatch : entity.operation → appel de service existant. */
  private async dispatch(
    entity: string,
    operation: string,
    tenantId: string,
    payload: Record<string, unknown>,
  ): Promise<unknown> {
    // invoice
    if (entity === 'invoice' && operation === 'create') {
      return this.invoices.create(tenantId, payload as unknown as CreateInvoiceDto);
    }
    if (entity === 'invoice' && operation === 'read') {
      const id = payload.id as string | undefined;
      return id
        ? this.invoices.findOne(tenantId, id)
        : this.invoices.findAll(tenantId);
    }

    // stock
    if (entity === 'stock' && operation === 'create_movement') {
      return this.stock.recordMovement(tenantId, payload as unknown as CreateMovementDto);
    }
    if (entity === 'stock' && operation === 'read') {
      // StockService expose getStockSummary (valorisation FIFO/CMUP réelle).
      const productId = payload.productId as string | undefined;
      if (!productId) {
        throw new BadRequestException('payload.productId requis pour stock.read');
      }
      return this.stock.getStockSummary(tenantId, productId);
    }

    // customer
    if (entity === 'customer' && operation === 'create') {
      return this.customers.create(tenantId, payload as unknown as CreateCustomerDto);
    }
    if (entity === 'customer' && operation === 'read') {
      const id = payload.id as string | undefined;
      return id
        ? this.customers.findOne(tenantId, id)
        : this.customers.findAll(tenantId);
    }

    // Le manifeste autorise l'opération mais le routeur local ne la couvre pas encore.
    throw new BadRequestException(
      `Opération « ${entity}.${operation} » déclarée mais non routée par le dispatcher local`,
    );
  }

  private reject(code: string, message: string): ExecutionResult {
    return { status: 'rejected', error: { code, message } };
  }

  private fromError(err: unknown): ExecutionResult {
    if (err instanceof NotFoundException) {
      return { status: 'rejected', error: { code: 'NOT_FOUND', message: err.message } };
    }
    if (err instanceof ForbiddenException) {
      return { status: 'rejected', error: { code: 'FORBIDDEN', message: err.message } };
    }
    if (err instanceof BadRequestException) {
      return { status: 'rejected', error: { code: 'BAD_REQUEST', message: err.message } };
    }
    const message = err instanceof Error ? err.message : 'Erreur interne';
    return { status: 'rejected', error: { code: 'INTERNAL', message } };
  }
}
