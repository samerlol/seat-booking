import { Body, Controller, Delete, HttpCode, Inject, Ip, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { UserId } from '../../../common/http/current-user.decorator';
import { EventId } from '../../../common/http/event-id.decorator';
import { jsonAnswer } from '../../../common/http/error-answer';
import type { Answer } from '../../idempotency/application/idempotency.service';
import { IdempotencyKey } from '../../idempotency/presentation/idempotency-key.decorator';
import { CancelHoldUseCase } from '../application/cancel-hold.use-case';
import { ConfirmHoldUseCase } from '../application/confirm-hold.use-case';
import { CreateHoldUseCase } from '../application/create-hold.use-case';

@Controller()
export class HoldsController {
  constructor(
    @Inject(CreateHoldUseCase) private readonly createHold: CreateHoldUseCase,
    @Inject(ConfirmHoldUseCase) private readonly confirmHold: ConfirmHoldUseCase,
    @Inject(CancelHoldUseCase) private readonly cancelHold: CancelHoldUseCase,
  ) {}

  @Post('events/:eventId/holds')
  async create(
    @UserId() userId: string,
    @Ip() address: string,
    @IdempotencyKey() key: string | undefined,
    @EventId() eventId: string,
    @Body() body: unknown,
    @Res() response: Response,
  ): Promise<void> {
    send(response, await this.createHold.execute({ eventId, userId, address, key, body }, jsonAnswer(201)));
  }

  @Post('holds/:holdId/confirm')
  async confirm(
    @UserId() userId: string,
    @IdempotencyKey() key: string | undefined,
    @Param('holdId') holdId: string,
    @Body() body: unknown,
    @Res() response: Response,
  ): Promise<void> {
    send(response, await this.confirmHold.execute({ holdId, userId, key, body }, jsonAnswer(200)));
  }

  @Delete('holds/:holdId')
  @HttpCode(204)
  cancel(@UserId() userId: string, @Param('holdId') holdId: string): Promise<void> {
    return this.cancelHold.execute(holdId, userId);
  }
}

/** Sends the text as it is, so that a repeated answer is the same in every byte (R9). */
function send(response: Response, answer: Answer): void {
  response.status(answer.status).type('json').send(answer.body);
}
