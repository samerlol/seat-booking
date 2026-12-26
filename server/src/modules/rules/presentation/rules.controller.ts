import { Controller, Get } from '@nestjs/common';
import { HOLD_MINUTES, MAX_SEATS_PER_HOLD } from '../../../config/rules';

/** The rule numbers that the page shows. Needs no X-User-Id, because the answer is the same for everyone. */
@Controller('rules')
export class RulesController {
  @Get()
  rules() {
    return { maxSeatsPerHold: MAX_SEATS_PER_HOLD, holdMinutes: HOLD_MINUTES };
  }
}
