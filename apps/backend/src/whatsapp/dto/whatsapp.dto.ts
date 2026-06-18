import { IsString, MaxLength, MinLength } from 'class-validator';

export class InboundMessageDto {
  @IsString()
  @MinLength(6)
  @MaxLength(40)
  customerPhone: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  message: string;
}
