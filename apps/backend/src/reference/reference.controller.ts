import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { Currency } from '../common/domain/money';
import { CountryProfile, listCountries } from '../common/domain/countries';
import { getDemoRateMicro } from '../common/domain/currency';
import { FxQueryDto } from './dto/reference.dto';

@Controller('reference')
export class ReferenceController {
  /** Référentiel des profils pays supportés (devise, locale, fuseau, TVA). */
  @Get('countries')
  countries(): CountryProfile[] {
    return listCountries();
  }

  /** Taux de change de démonstration (micro-unités) pour une paire de devises. */
  @Get('fx')
  fx(@Query() query: FxQueryDto): { from: string; to: string; rateMicro: number } {
    try {
      const rateMicro = getDemoRateMicro(query.from as Currency, query.to as Currency);
      return { from: query.from, to: query.to, rateMicro };
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
  }
}
