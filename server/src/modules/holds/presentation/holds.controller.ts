import { Body, Controller, Delete, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { REDIS } from '../../../infrastructure/connections.module';
import { createHold, type Hold } from '../application/create-hold';
import { cancelHold, confirmHold, expireOverdueHold } from '../application/end-hold';
import { answerOnce, IdempotencyKey, type Answer } from '../../idempotency/application/idempotency';
import { Jobs } from '../../../infrastructure/queue/job-queue';
import { checkRateLimit } from '../../rate-limiting/application/rate-limiter';
import { UserId } from '../../../common/http/current-user.decorator';
import { jsonAnswer } from '../../../common/http/error-answer';

@Controller()
export class HoldsController {
  constructor(
    @Inject(DataSource) private readonly db: DataSource,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(Jobs) private readonly jobs: Jobs,
  ) {}

  @Post('events/:eventId/holds')
  async create(
    @UserId() userId: string,
    @IdempotencyKey() key: string | undefined,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
    @Res() response: Response,
  ): Promise<void> {
    // The user's last hold may be over without any worker having noticed yet.
    this.jobs.serveWaitlistSoon(await expireOverdueHold(this.db, eventId, userId));

    let newHold: Hold | undefined; // stays empty when a saved answer is given again
    const answer = await answerOnce(this.db, {
      userId,
      key,
      request: ['hold', eventId, body],
      toAnswer: jsonAnswer(201),
      checkLimit: () => checkRateLimit(this.redis, userId),
      run: async (tx) => (newHold = await createHold(tx, eventId, userId, body)),
    });
    if (newHold) this.jobs.expireHoldLater(newHold.holdId);
    send(response, answer);
  }

  @Post('holds/:holdId/confirm')
  async confirm(
    @UserId() userId: string,
    @IdempotencyKey() key: string | undefined,
    @Param('holdId') holdId: string,
    @Body() body: unknown,
    @Res() response: Response,
  ): Promise<void> {
    const answer = await answerOnce(this.db, {
      userId,
      key,
      request: ['confirm', holdId, body],
      toAnswer: jsonAnswer(200),
      run: (tx) => confirmHold(tx, holdId, userId),
    });
    send(response, answer);
  }

  @Delete('holds/:holdId')
  @HttpCode(204)
  async cancel(@UserId() userId: string, @Param('holdId') holdId: string): Promise<void> {
    this.jobs.serveWaitlistSoon(await cancelHold(this.db, holdId, userId));
  }
}

function send(response: Response, answer: Answer): void {
  response.status(answer.status).type('json').send(answer.body);
}
