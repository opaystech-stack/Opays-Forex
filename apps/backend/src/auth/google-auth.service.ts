import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { hash } from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import {
  ACCESS_SECRET,
  ACCESS_TTL,
  REFRESH_SECRET,
  REFRESH_TTL,
} from '../common/auth/auth.constants';
import { AuthUser, Role } from '../common/auth/roles.enum';
import { TenantEntity } from './tenant.entity';
import { UserEntity } from './user.entity';

interface GoogleTokenResponse {
  access_token: string;
  id_token?: string;
}

interface GoogleUserInfo {
  sub: string;
  email?: string;
  email_verified?: boolean;
  given_name?: string;
  family_name?: string;
  name?: string;
  picture?: string;
}

export interface GoogleCallbackContext {
  storedState: string | null;
  clearStateCookie: () => void;
}

export interface PublicUser {
  id: string;
  tenantId: string;
  name: string;
  phone: string;
  role: Role;
}

function derivePhoneFromGoogleId(googleId: string): string {
  return `google:${googleId.slice(0, 16)}`;
}

function fallbackName(info: GoogleUserInfo): string {
  return (
    info.name ??
    [info.given_name, info.family_name].filter(Boolean).join(' ') ??
    'Utilisateur Google'
  );
}

@Injectable()
export class GoogleAuthService {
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

  async callback(code: string, state: string, ctx: GoogleCallbackContext) {
    if (!state || state !== ctx.storedState) {
      throw new UnauthorizedException('État OAuth invalide ou manquant');
    }
    ctx.clearStateCookie();

    const clientId = process.env.GOOGLE_CLIENT_ID ?? '';
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET ?? '';
    const redirectUri = process.env.GOOGLE_CALLBACK_URL ?? 'http://localhost:3000/auth/google/callback';

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) {
      throw new UnauthorizedException('Échec de léchange du code Google OAuth');
    }
    const tokenData = (await tokenRes.json()) as GoogleTokenResponse;

    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!userRes.ok) {
      throw new UnauthorizedException('Impossible de récupérer le profil Google');
    }
    const info = (await userRes.json()) as GoogleUserInfo;

    if (!info.sub) {
      throw new UnauthorizedException('Profil Google invalide');
    }

    let user = await this.users.findOne({ where: { googleId: info.sub } });

    if (!user) {
      const email = info.email ?? null;
      const name = fallbackName(info);
      const phone = derivePhoneFromGoogleId(info.sub);

      user = await this.dataSource.transaction(async (manager) => {
        const tenant = manager.create(TenantEntity, {
          id: randomUUID(),
          name,
        });
        await manager.save(tenant);

        const entity = manager.create(UserEntity, {
          id: randomUUID(),
          tenantId: tenant.id,
          name,
          phone,
          googleId: info.sub,
          email,
          passwordHash: await hash(randomUUID(), 10),
          role: Role.PROPRIETAIRE,
        });
        return manager.save(entity);
      });
    }

    return {
      accessToken: this.signAccess(user),
      refreshToken: this.signRefresh(user),
      user: this.toPublic(user),
    };
  }
}
