import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { UserEntity } from '../auth/user.entity';
import { InviteUserDto, UpdateTeamMemberDto } from '../auth/dto/team.dto';
import { Role } from '../common/auth/roles.enum';

@Injectable()
export class TeamService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
  ) {}

  async invite(tenantId: string, dto: InviteUserDto): Promise<UserEntity> {
    const existing = await this.users.findOne({ where: { phone: dto.phone } });
    if (existing) {
      throw new ConflictException('Ce numéro est déjà utilisé.');
    }
    const passwordHash = await bcrypt.hash(randomUUID().slice(0, 10), 10);
    const user = this.users.create({
      id: randomUUID(),
      tenantId,
      name: dto.name,
      phone: dto.phone,
      role: dto.role,
      passwordHash,
      isActive: true,
    });
    return this.users.save(user);
  }

  list(tenantId: string): Promise<UserEntity[]> {
    return this.users.find({
      where: { tenantId },
      order: { createdAt: 'DESC' },
      select: ['id', 'name', 'phone', 'role', 'isActive', 'createdAt'],
    });
  }

  async update(tenantId: string, id: string, dto: UpdateTeamMemberDto): Promise<UserEntity> {
    const user = await this.users.findOne({ where: { id, tenantId } });
    if (!user) {
      throw new NotFoundException('Collaborateur introuvable.');
    }
    if (dto.name !== undefined) user.name = dto.name;
    if (dto.role !== undefined) user.role = dto.role;
    if (dto.isActive !== undefined) user.isActive = dto.isActive;
    return this.users.save(user);
  }

  async remove(tenantId: string, id: string): Promise<void> {
    const user = await this.users.findOne({ where: { id, tenantId } });
    if (!user) {
      throw new NotFoundException('Collaborateur introuvable.');
    }
    await this.users.remove(user);
  }
}
