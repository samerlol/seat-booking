import { Body, Controller, Delete, HttpCode, Inject, Param, Post } from '@nestjs/common';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { REDIS } from './connections.module';
import { createHold } from './create-hold';
import { cancelHold, confirmHold, expireOverdueHold } from './end-hold';
import { Jobs } from './jobs';
import { UserId } from './user-id';

@Controller()
export class HoldsController {
  constructor(
    @Inject(DataSource) private readonly db: DataSource,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(Jobs) private readonly jobs: Jobs,
  ) {}

  @Post('events/:eventId/holds')
  async create(@UserId() userId: string, @Param('eventId') eventId: string, @Body() body: unknown) {
    // The user's last hold may be over without any worker having noticed yet.
    this.jobs.serveWaitlistSoon(await expireOverdueHold(this.db, eventId, userId));
    const hold = await createHold(this.db, this.redis, eventId, userId, body);
    this.jobs.expireHoldLater(hold.holdId);
    return hold;
  }

  @Post('holds/:holdId/confirm')
  @HttpCode(200)
  confirm(@UserId() userId: string, @Param('holdId') holdId: string) {
    return confirmHold(this.db, holdId, userId);
  }

  @Delete('holds/:holdId')
  @HttpCode(204)
  async cancel(@UserId() userId: string, @Param('holdId') holdId: string): Promise<void> {
    this.jobs.serveWaitlistSoon(await cancelHold(this.db, holdId, userId));
  }
}
