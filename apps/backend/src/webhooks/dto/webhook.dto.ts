import { ArrayNotEmpty, IsArray, IsBoolean, IsString, IsUrl } from 'class-validator';

export class CreateWebhookDto {
  @IsString()
  @IsUrl({ require_tld: false })
  url: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  events: string[];
}

export class ToggleWebhookDto {
  @IsBoolean()
  active: boolean;
}
