import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { CreateStoreDto, UpdateStoreDto } from './dto/store.dto';
import { StoreEntity } from './store.entity';

@Injectable()
export class StoresService {
  constructor(
    @InjectRepository(StoreEntity)
    private readonly repo: Repository<StoreEntity>,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  async create(tenantId: string, dto: CreateStoreDto): Promise<StoreEntity> {
    // Quota de boutiques selon le plan d'abonnement (multi-boutiques = fonctionnalité payante).
    await this.subscriptions.assertStoreQuota(tenantId);
    return this.repo.save(
      this.repo.create({
        id: randomUUID(),
        tenantId,
        name: dto.name,
        location: dto.location ?? null,
        latitude: dto.latitude ?? null,
        longitude: dto.longitude ?? null,
      }),
    );
  }

  findAll(tenantId: string): Promise<StoreEntity[]> {
    return this.repo.find({ where: { tenantId }, order: { createdAt: 'ASC' } });
  }

  async findOne(tenantId: string, id: string): Promise<StoreEntity> {
    const store = await this.repo.findOne({ where: { id, tenantId } });
    if (!store) {
      throw new NotFoundException(`Magasin introuvable: ${id}`);
    }
    return store;
  }

  async update(tenantId: string, id: string, dto: UpdateStoreDto): Promise<StoreEntity> {
    const store = await this.findOne(tenantId, id);
    Object.assign(store, dto);
    return this.repo.save(store);
  }
}
