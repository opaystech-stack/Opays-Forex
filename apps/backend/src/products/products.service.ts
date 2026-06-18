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

  async create(dto: CreateProductDto): Promise<ProductEntity> {
    const entity = this.repo.create({
      id: randomUUID(),
      name: dto.name,
      sku: dto.sku?.trim() || this.generateSku(dto.name, dto.category),
      description: dto.description ?? null,
      category: dto.category ?? null,
      sellingPriceMinor: dto.sellingPriceMinor,
      currency: dto.currency ?? 'USD',
      barcode: dto.barcode ?? null,
      lowStockThreshold: dto.lowStockThreshold ?? 0,
    });
    return this.repo.save(entity);
  }

  findAll(): Promise<ProductEntity[]> {
    return this.repo.find({ order: { createdAt: 'DESC' } });
  }

  async findOne(id: string): Promise<ProductEntity> {
    const product = await this.repo.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException(`Produit introuvable: ${id}`);
    }
    return product;
  }

  async update(id: string, dto: UpdateProductDto): Promise<ProductEntity> {
    const product = await this.findOne(id);
    Object.assign(product, dto);
    return this.repo.save(product);
  }

  async remove(id: string): Promise<void> {
    const product = await this.findOne(id);
    await this.repo.remove(product);
  }
}
