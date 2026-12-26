import { Module } from '@nestjs/common';
import { RateLimiter } from './application/rate-limiter';
import { UsersPerAddress } from './application/users-per-address';

@Module({ providers: [RateLimiter, UsersPerAddress], exports: [RateLimiter, UsersPerAddress] })
export class RateLimitingModule {}
