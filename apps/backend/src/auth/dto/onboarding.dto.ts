import { IsEnum, IsOptional, IsString } from 'class-validator';
import { Role } from '../../common/auth/roles.enum';
import { TENANT_SECTORS } from '../tenant.entity';

export class OnboardingDto {
  @IsEnum(TENANT_SECTORS)
  sector: (typeof TENANT_SECTORS)[number];

  @IsEnum(Role)
  role: Role;

  @IsOptional()
  @IsString()
  businessName?: string;
}
