import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { UserEntity } from '../../auth/user.entity';
import { CustomersService } from '../../customers/customers.service';
import { CreateCustomerDto } from '../../customers/dto/create-customer.dto';
import { InvoicesService } from '../../invoices/invoices.service';
import { CreateInvoiceDto } from '../../invoices/dto/create-invoice.dto';
import { ProductsService } from '../../products/products.service';
import { SalesService } from '../../sales/sales.service';
import { CreateSaleDto } from '../../sales/dto/create-sale.dto';
import { StockService } from '../../stock/stock.service';
import { CreateMovementDto } from '../../stock/dto/create-movement.dto';
import type {
  BulkBreakResult,
  OipDataProvider,
  OipExecutionContext,
} from './oip-data-provider';

/**
 * Adaptateur Biz de l'interface SDK OIP `OipDataProvider` (Clean Architecture).
 *
 * Implémente l'accès aux tables Opays Biz via les services NestJS EXISTANTS
 * (aucune requête SQL en dur). Garantit l'isolation étanche entre boutiques :
 *  - `resolveTenantByPhone` interroge `users` (index unique sur `phone`) ;
 *  - chaque opération de lecture/écriture force le `tenantId` du contexte ;
 *  - `stripForeignTenant` retire toute clé `tenantId` injectée par le LLM/client
 *    (anti-usurpation inter-boutiques).
 */
@Injectable()
export class BizDataProvider implements OipDataProvider {
  constructor(
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
    private readonly customers: CustomersService,
    private readonly products: ProductsService,
    private readonly sales: SalesService,
    private readonly invoices: InvoicesService,
    private readonly stock: StockService,
    private readonly dataSource: DataSource,
  ) {}

  /** Interroge la base pour identifier le marchand (tenant) lié au numéro WhatsApp. */
  async resolveTenantByPhone(fromNumber: string): Promise<string | null> {
    const normalized = this.normalizePhone(fromNumber);
    const user = await this.users.findOne({ where: { phone: normalized } });
    return user?.tenantId ?? null;
  }

  // ---- Lecture (cloisonnée par ctx.tenantId) ----

  async listCustomers(ctx: OipExecutionContext): Promise<unknown[]> {
    this.assertSameTenant(ctx);
    const rows = await this.customers.findAll(ctx.tenantId);
    return this.stripTenant(rows as unknown[]);
  }

  async listProducts(ctx: OipExecutionContext): Promise<unknown[]> {
    this.assertSameTenant(ctx);
    const rows = await this.products.findAll(ctx.tenantId);
    return this.stripTenant(rows as unknown[]);
  }

  async getStock(ctx: OipExecutionContext, productId: string): Promise<unknown> {
    this.assertSameTenant(ctx);
    return this.stock.getStockSummary(ctx.tenantId, productId);
  }

  // ---- Écriture (cloisonnée par ctx.tenantId) ----

  async creerVente(
    ctx: OipExecutionContext,
    payload: Record<string, unknown>,
  ): Promise<unknown> {
    this.assertSameTenant(ctx);
    const dto = this.stripForeignTenant(payload) as unknown as CreateSaleDto;
    return this.sales.create(ctx.tenantId, dto);
  }

  async creerFacture(
    ctx: OipExecutionContext,
    payload: Record<string, unknown>,
  ): Promise<unknown> {
    this.assertSameTenant(ctx);
    const dto = this.stripForeignTenant(payload) as unknown as CreateInvoiceDto;
    return this.invoices.create(ctx.tenantId, dto);
  }

  async enregistrerMouvement(
    ctx: OipExecutionContext,
    payload: Record<string, unknown>,
  ): Promise<unknown> {
    this.assertSameTenant(ctx);
    const dto = this.stripForeignTenant(payload) as unknown as CreateMovementDto;
    return this.stock.recordMovement(ctx.tenantId, dto);
  }

  async autoBulkBreak(
    ctx: OipExecutionContext,
    productId: string,
    requestedRetailQty: number,
  ): Promise<BulkBreakResult> {
    this.assertSameTenant(ctx);
    const product = await this.products.findOne(ctx.tenantId, productId);
    return this.stock.autoBulkBreak(
      this.dataSource.manager,
      ctx.tenantId,
      product,
      requestedRetailQty,
    );
  }

  // ---- Helpers de sécurité ----

  /**
   * Rejette si le contexte d'exécution est dépourvu de tenantId.
   * Le tenantId provient DU SERVEUR (résolu depuis WhatsApp), jamais du payload.
   */
  private assertSameTenant(ctx: OipExecutionContext): void {
    if (!ctx || !ctx.tenantId) {
      throw new Error('Contexte d’exécution sans tenantId (refusé)');
    }
  }

  /** Retire toute clé de tenant potentiellement injectée par le LLM/client. */
  private stripForeignTenant(payload: Record<string, unknown>): Record<string, unknown> {
    const clone = { ...payload };
    delete (clone as Record<string, unknown>).tenantId;
    delete (clone as Record<string, unknown>).tenant_id;
    return clone;
  }

  /** Retire la clé tenantId des objets RENVOYÉS (anti-exfiltration inter-boutiques). */
  private stripTenant(rows: unknown[]): unknown[] {
    return rows.map((row) => {
      if (row && typeof row === 'object') {
        const clone = { ...(row as Record<string, unknown>) };
        delete clone.tenantId;
        delete clone.tenant_id;
        return clone;
      }
      return row;
    });
  }

  /** Normalise un numéro E.164 (retire espaces, +, 00). */
  private normalizePhone(raw: string): string {
    return raw.replace(/[\s+]/g, '').replace(/^00/, '');
  }
}
