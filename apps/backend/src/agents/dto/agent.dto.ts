import { IsBoolean } from 'class-validator';

export class ToggleAgentDto {
  @IsBoolean()
  enabled: boolean;
}
