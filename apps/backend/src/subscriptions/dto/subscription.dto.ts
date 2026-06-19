import { IsIn } from 'class-validator';
import { PLAN_CODES, PlanCode } from '../domain/plan';

export class ChangePlanDto {
  @IsIn(PLAN_CODES)
  planCode: PlanCode;
}
