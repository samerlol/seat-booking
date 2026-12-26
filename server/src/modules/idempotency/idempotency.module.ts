import { Module } from '@nestjs/common';
import { IdempotencyService } from './application/idempotency.service';
import { IdempotencyRepository } from './infrastructure/idempotency.repository';

@Module({ providers: [IdempotencyService, IdempotencyRepository], exports: [IdempotencyService, IdempotencyRepository] })
export class IdempotencyModule {}
