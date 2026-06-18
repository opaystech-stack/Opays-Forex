import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, In, Repository } from 'typeorm';
import { TenantEntity } from '../auth/tenant.entity';
import { CustomerEntity } from '../customers/customer.entity';
import { ProductEntity } from '../products/product.entity';
import { SalesService } from '../sales/sales.service';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { InvoiceCounterEntity } from './invoice-counter.entity';
import { InvoiceEntity } from './invoice.entity';
import { InvoicePdfService } from './invoice-pdf.service';

@Injectable()
export class InvoicesService {
  constructor(
    @InjectRepository(InvoiceEntity)
    private readonly invoices: Repository<InvoiceEntity>,
    @InjectRepository(ProductEntity)
    private readonly products: Repository<ProductEntity>,
    @InjectRepository(CustomerEntity)
    private readonly customers: Repository<CustomerEntity>,
    @InjectRepository(TenantEntity)
    private readonly tenants: Repository<TenantEntity>,
    private readonly sales: SalesService,
    private readonly pdf: InvoicePdfService,
    private readonly dataSource: DataSource,
  ) {}

  private formatNumber(seq: number): string {
    const year = new Date().getFullYear();
    return `INV-${year}-${String(seq).padStart(6, '0')}`;
  }

  async create(tenantId: string, dto: CreateInvoiceDto): Promise<InvoiceEntity> {
    // Charge la vente (cloisonnée au tenant ; 404 sinon).
    const sale = await this.sales.findOne(tenantId, dto.saleId);

    return this.dataSource.transaction(async (manager) => {
      // Allocation atomique du prochain numéro séquentiel pour ce tenant.
      let counter = await manager.findOne(InvoiceCounterEntity, { where: { tenantId } });
      if (!counter) {
        counter = manager.create(InvoiceCounterEntity, { tenantId, lastNumber: 0 });
      }
      counter.lastNumber += 1;
      await manager.save(counter);

      const invoice = manager.create(InvoiceEntity, {
        id: randomUUID(),
        tenantId,
        number: this.formatNumber(counter.lastNumber),
        saleId: sale.id,
        customerId: sale.customerId ?? null,
        currency: sale.currency,
        subtotalMinor: sale.subtotalMinor,
        discountMinor: sale.discountMinor,
        totalMinor: sale.totalMinor,
      });
      return manager.save(invoice);
    });
  }

  findAll(tenantId: string): Promise<InvoiceEntity[]> {
    return this.invoices.find({ where: { tenantId }, order: { issuedAt: 'DESC' } });
  }

  async findOne(tenantId: string, id: string): Promise<InvoiceEntity> {
    const invoice = await this.invoices.findOne({ where: { id, tenantId } });
    if (!invoice) {
      throw new NotFoundException(`Facture introuvable: ${id}`);
    }
    return invoice;
  }

  async renderPdf(tenantId: string, id: string): Promise<{ buffer: Buffer; number: string }> {
    const invoice = await this.findOne(tenantId, id);
    const sale = await this.sales.findOne(tenantId, invoice.saleId);

    const productIds = [...new Set(sale.lines.map((l) => l.productId))];
    const products = productIds.length
      ? await this.products.find({ where: { id: In(productIds), tenantId } })
      : [];
    const nameById = new Map(products.map((p) => [p.id, p.name]));

    const tenant = await this.tenants.findOne({ where: { id: tenantId } });
    let customerName: string | null = null;
    if (invoice.customerId) {
      const customer = await this.customers.findOne({
        where: { id: invoice.customerId, tenantId },
      });
      customerName = customer?.name ?? null;
    }

    const buffer = await this.pdf.generate({
      number: invoice.number,
      issuedAt: invoice.issuedAt,
      businessName: tenant?.name ?? 'OpaysBiz',
      customerName,
      currency: invoice.currency,
      lines: sale.lines.map((l) => ({
        label: nameById.get(l.productId) ?? l.productId,
        quantity: l.quantity,
        unitPriceMinor: l.unitPriceMinor,
        lineTotalMinor: l.lineTotalMinor,
      })),
      subtotalMinor: invoice.subtotalMinor,
      discountMinor: invoice.discountMinor,
      totalMinor: invoice.totalMinor,
    });

    return { buffer, number: invoice.number };
  }
}
