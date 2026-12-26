import { Module } from '@nestjs/common';
import { RateLimiter } from './application/rate-limiter';

@Module({ providers: [RateLimiter], exports: [RateLimiter] })
export class RateLimitingModule {}
