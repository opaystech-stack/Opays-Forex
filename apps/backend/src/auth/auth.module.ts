import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ACCESS_SECRET, ACCESS_TTL } from '../common/auth/auth.constants';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { GoogleAuthService } from './google-auth.service';
import { TenantEntity } from './tenant.entity';
import { UserEntity } from './user.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserEntity, TenantEntity]),
    JwtModule.register({
      secret: ACCESS_SECRET,
      signOptions: { expiresIn: ACCESS_TTL },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, GoogleAuthService],
  exports: [JwtModule],
})
export class AuthModule {}
