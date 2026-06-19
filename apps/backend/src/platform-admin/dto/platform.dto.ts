import { IsIn } from 'class-validator';
import { PLAN_CODES, PlanCode } from '../../subscriptions/domain/plan';

export class SetTenantPlanDto {
  @IsIn(PLAN_CODES)
  planCode: PlanCode;
}
