import { Body, Controller, Inject, Param, Post } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createHold } from './create-hold';
import { UserId } from './user-id';

@Controller()
export class HoldsController {
  constructor(@Inject(DataSource) private readonly db: DataSource) {}

  @Post('events/:eventId/holds')
  create(@UserId() userId: string, @Param('eventId') eventId: string, @Body() body: unknown) {
    return createHold(this.db, eventId, userId, body);
  }
}
