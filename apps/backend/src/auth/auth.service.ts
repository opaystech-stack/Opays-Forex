import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import {
  ACCESS_SECRET,
  ACCESS_TTL,
  REFRESH_SECRET,
  REFRESH_TTL,
} from '../common/auth/auth.constants';
import { AuthUser, Role } from '../common/auth/roles.enum';
import { LoginDto, RefreshDto, RegisterDto } from './dto/auth.dto';
import { OnboardingDto } from './dto/onboarding.dto';
import { TenantEntity } from './tenant.entity';
import { UserEntity } from './user.entity';

const SALT_ROUNDS = 10;

export interface PublicUser {
  id: string;
  tenantId: string;
  name: string;
  phone: string;
  role: Role;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
    private readonly jwt: JwtService,
    private readonly dataSource: DataSource,
  ) {}

  private toPublic(user: UserEntity): PublicUser {
    return {
      id: user.id,
      tenantId: user.tenantId,
      name: user.name,
      phone: user.phone,
      role: user.role,
    };
  }

  private signAccess(user: UserEntity): string {
    const payload: AuthUser = {
      sub: user.id,
      tenantId: user.tenantId,
      role: user.role,
      phone: user.phone,
    };
    return this.jwt.sign(payload, { secret: ACCESS_SECRET, expiresIn: ACCESS_TTL });
  }

  private signRefresh(user: UserEntity): string {
    return this.jwt.sign(
      { sub: user.id, tenantId: user.tenantId },
      { secret: REFRESH_SECRET, expiresIn: REFRESH_TTL },
    );
  }

  async register(dto: RegisterDto) {
    const existing = await this.users.findOne({ where: { phone: dto.phone } });
    if (existing) {
      throw new ConflictException('Ce numéro de téléphone est déjà enregistré');
    }

    const passwordHash = await bcrypt.hash(dto.password, SALT_ROUNDS);

    const user = await this.dataSource.transaction(async (manager) => {
      const tenant = manager.create(TenantEntity, {
        id: randomUUID(),
        name: dto.businessName,
      });
      await manager.save(tenant);

      const entity = manager.create(UserEntity, {
        id: randomUUID(),
        tenantId: tenant.id,
        name: dto.name,
        phone: dto.phone,
        passwordHash,
        role: Role.PROPRIETAIRE,
      });
      return manager.save(entity);
    });

    return {
      accessToken: this.signAccess(user),
      refreshToken: this.signRefresh(user),
      user: this.toPublic(user),
    };
  }

  async login(dto: LoginDto) {
    const user = await this.users.findOne({ where: { phone: dto.phone } });
    if (!user) {
      throw new UnauthorizedException('Identifiants invalides');
    }
    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('Identifiants invalides');
    }
    return {
      accessToken: this.signAccess(user),
      refreshToken: this.signRefresh(user),
      user: this.toPublic(user),
    };
  }

  async refresh(dto: RefreshDto) {
    let payload: { sub: string };
    try {
      payload = this.jwt.verify(dto.refreshToken, { secret: REFRESH_SECRET });
    } catch {
      throw new UnauthorizedException('Refresh token invalide ou expiré');
    }
    const user = await this.users.findOne({ where: { id: payload.sub } });
    if (!user) {
      throw new UnauthorizedException('Utilisateur introuvable');
    }
    return { accessToken: this.signAccess(user) };
  }

  async me(userId: string): Promise<PublicUser> {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('Utilisateur introuvable');
    }
    return this.toPublic(user);
  }

  /**
   * Persiste les préférences d'onboarding (secteur + rôle) pour l'utilisateur courant.
   * Met à jour le tenant (secteur) et l'utilisateur (rôle), puis renvoie un nouveau JWT
   * reflétant le rôle choisi.
   */
  async saveOnboarding(
    userId: string,
    dto: OnboardingDto,
  ): Promise<{ user: PublicUser; accessToken: string }> {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Utilisateur introuvable');
    }

    if (dto.role === Role.SUPER_ADMIN) {
      throw new UnauthorizedException('Rôle interdit');
    }

    if (user.role !== dto.role) {
      user.role = dto.role;
      await this.users.save(user);
    }

    if (dto.sector) {
      await this.dataSource
        .createQueryBuilder()
        .update(TenantEntity)
        .set({ sector: dto.sector })
        .where('id = :id', { id: user.tenantId })
        .execute();
    }

    const accessToken = this.signAccess(user);
    return { user: this.toPublic(user), accessToken };
  }
}
