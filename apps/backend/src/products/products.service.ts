import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductEntity } from './product.entity';

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(ProductEntity)
    private readonly repo: Repository<ProductEntity>,
  ) {}

  private generateSku(name: string, category?: string): string {
    const slug = (category ?? name)
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 8);
    const suffix = randomUUID().slice(0, 6).toUpperCase();
    return `${slug || 'PRD'}-${suffix}`;
  }

  async create(tenantId: string, dto: CreateProductDto): Promise<ProductEntity> {
    const entity = this.repo.create({
      id: randomUUID(),
      tenantId,
      name: dto.name,
      sku: dto.sku?.trim() || this.generateSku(dto.name, dto.category),
      description: dto.description ?? null,
      category: dto.category ?? null,
      sellingPriceMinor: dto.sellingPriceMinor,
      currency: dto.currency ?? 'USD',
      barcode: dto.barcode ?? null,
      lowStockThreshold: dto.lowStockThreshold ?? 0,
      sellingMode: dto.sellingMode ?? 'DETAIL',
      wholesaleUnit: dto.wholesaleUnit ?? null,
      retailUnit: dto.retailUnit ?? null,
      conversionFactor: dto.conversionFactor ?? 1,
    });
    return this.repo.save(entity);
  }

  findAll(tenantId: string): Promise<ProductEntity[]> {
    return this.repo.find({ where: { tenantId }, order: { createdAt: 'DESC' } });
  }

  async findByBarcode(tenantId: string, barcode: string): Promise<ProductEntity | null> {
    const product = await this.repo.findOne({ where: { tenantId, barcode } });
    return product ?? null;
  }

  async findOne(tenantId: string, id: string): Promise<ProductEntity> {
    const product = await this.repo.findOne({ where: { id, tenantId } });
    if (!product) {
      throw new NotFoundException(`Produit introuvable: ${id}`);
    }
    return product;
  }

  async update(tenantId: string, id: string, dto: UpdateProductDto): Promise<ProductEntity> {
    const product = await this.findOne(tenantId, id);
    Object.assign(product, dto);
    return this.repo.save(product);
  }

  async remove(tenantId: string, id: string): Promise<void> {
    const product = await this.findOne(tenantId, id);
    await this.repo.remove(product);
  }
}
