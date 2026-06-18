import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import { ProductEntity } from '../products/product.entity';
import { StockService } from '../stock/stock.service';
import { StoresService } from '../stores/stores.service';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { TransferEntity } from './transfer.entity';

@Injectable()
export class TransfersService {
  constructor(
    @InjectRepository(TransferEntity)
    private readonly repo: Repository<TransferEntity>,
    @InjectRepository(ProductEntity)
    private readonly products: Repository<ProductEntity>,
    private readonly stores: StoresService,
    private readonly stock: StockService,
    private readonly dataSource: DataSource,
  ) {}

  async create(tenantId: string, dto: CreateTransferDto): Promise<TransferEntity> {
    if (dto.fromStoreId === dto.toStoreId) {
      throw new BadRequestException('Les magasins source et destination doivent différer');
    }
    await this.stores.findOne(tenantId, dto.fromStoreId);
    await this.stores.findOne(tenantId, dto.toStoreId);
    const product = await this.products.findOne({ where: { id: dto.productId, tenantId } });
    if (!product) {
      throw new NotFoundException(`Produit introuvable: ${dto.productId}`);
    }

    return this.repo.save(
      this.repo.create({
        id: randomUUID(),
        tenantId,
        productId: dto.productId,
        fromStoreId: dto.fromStoreId,
        toStoreId: dto.toStoreId,
        quantity: dto.quantity,
        status: 'PENDING',
      }),
    );
  }

  findAll(tenantId: string): Promise<TransferEntity[]> {
    return this.repo.find({ where: { tenantId }, order: { createdAt: 'DESC' } });
  }

  async findOne(tenantId: string, id: string): Promise<TransferEntity> {
    const transfer = await this.repo.findOne({ where: { id, tenantId } });
    if (!transfer) {
      throw new NotFoundException(`Transfert introuvable: ${id}`);
    }
    return transfer;
  }

  /** PENDING → IN_TRANSIT : déduit le stock à la source, fige le coût moyen. */
  async ship(tenantId: string, id: string): Promise<TransferEntity> {
    return this.dataSource.transaction(async (manager) => {
      const transfer = await manager.findOne(TransferEntity, { where: { id, tenantId } });
      if (!transfer) {
        throw new NotFoundException(`Transfert introuvable: ${id}`);
      }
      if (transfer.status !== 'PENDING') {
        throw new BadRequestException(`Transfert non expédiable (statut ${transfer.status})`);
      }

      const available = await this.stock.getQuantityTx(
        manager,
        tenantId,
        transfer.productId,
        transfer.fromStoreId,
      );
      if (available < transfer.quantity) {
        throw new BadRequestException(
          `Stock insuffisant au magasin source: disponible ${available}, demandé ${transfer.quantity}`,
        );
      }

      const unitCost = await this.stock.getAvgUnitCostTx(
        manager,
        tenantId,
        transfer.productId,
        transfer.fromStoreId,
      );

      await this.stock.recordMovementTx(manager, {
        tenantId,
        productId: transfer.productId,
        storeId: transfer.fromStoreId,
        type: 'OUT',
        quantity: transfer.quantity,
        reason: `Transfert ${transfer.id} (expédition)`,
      });

      transfer.status = 'IN_TRANSIT';
      transfer.unitCostMinor = unitCost;
      transfer.shippedAt = new Date();
      return manager.save(transfer);
    });
  }

  /** IN_TRANSIT → RECEIVED : ajoute le stock à la destination au coût figé. */
  async receive(tenantId: string, id: string): Promise<TransferEntity> {
    return this.dataSource.transaction(async (manager) => {
      const transfer = await manager.findOne(TransferEntity, { where: { id, tenantId } });
      if (!transfer) {
        throw new NotFoundException(`Transfert introuvable: ${id}`);
      }
      if (transfer.status !== 'IN_TRANSIT') {
        throw new BadRequestException(`Transfert non réceptionnable (statut ${transfer.status})`);
      }

      await this.stock.recordMovementTx(manager, {
        tenantId,
        productId: transfer.productId,
        storeId: transfer.toStoreId,
        type: 'IN',
        quantity: transfer.quantity,
        unitCostMinor: transfer.unitCostMinor ?? 0,
        reason: `Transfert ${transfer.id} (réception)`,
      });

      transfer.status = 'RECEIVED';
      transfer.receivedAt = new Date();
      return manager.save(transfer);
    });
  }

  /** Annulation : PENDING (sans effet) ou IN_TRANSIT (restitue le stock à la source). */
  async cancel(tenantId: string, id: string): Promise<TransferEntity> {
    return this.dataSource.transaction(async (manager) => {
      const transfer = await manager.findOne(TransferEntity, { where: { id, tenantId } });
      if (!transfer) {
        throw new NotFoundException(`Transfert introuvable: ${id}`);
      }
      if (transfer.status === 'RECEIVED' || transfer.status === 'CANCELLED') {
        throw new BadRequestException(`Transfert non annulable (statut ${transfer.status})`);
      }

      if (transfer.status === 'IN_TRANSIT') {
        // Restitution : la marchandise revient à la source.
        await this.stock.recordMovementTx(manager, {
          tenantId,
          productId: transfer.productId,
          storeId: transfer.fromStoreId,
          type: 'IN',
          quantity: transfer.quantity,
          unitCostMinor: transfer.unitCostMinor ?? 0,
          reason: `Transfert ${transfer.id} (annulation/restitution)`,
        });
      }

      transfer.status = 'CANCELLED';
      transfer.cancelledAt = new Date();
      return manager.save(transfer);
    });
  }
}
