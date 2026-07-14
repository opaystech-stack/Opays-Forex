import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { Role } from '../common/auth/roles.enum';
import { StoreEntity } from './store.entity';

/**
 * `UserStoreAccessEntity` — rattachement d'un utilisateur à une boutique avec un rôle
 * spécifique à cette boutique (Phase 3, multi-store RBAC).
 *
 * Un utilisateur peut avoir un rôle global (sur `UserEntity.role`) + des rôles par boutique.
 * Si aucune entrée n'existe pour une boutique, le rôle global s'applique (fallback).
 * Si des entrées existent, le rôle par boutique prime pour les actions cloisonnées.
 */
@Entity('user_store_access')
@Index(['userId', 'storeId'], { unique: true })
export class UserStoreAccessEntity {
  @PrimaryColumn('varchar')
  id: string;

  @Column('varchar')
  userId: string;

  @Column('varchar')
  tenantId: string;

  @Column('varchar')
  storeId: string;

  @Column('varchar')
  role: Role;

  @ManyToOne(() => StoreEntity, { eager: false })
  @JoinColumn({ name: 'storeId', referencedColumnName: 'id' })
  store?: StoreEntity;
}