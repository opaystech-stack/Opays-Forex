import { IsOptional, IsString, MaxLength } from 'class-validator';

export class AssistantAskDto {
  @IsString()
  @MaxLength(500)
  question: string;
}

export class VoiceSaleDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  text?: string;
}
