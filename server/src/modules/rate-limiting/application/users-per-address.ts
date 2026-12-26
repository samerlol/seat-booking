import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { DomainError } from '../../../common/domain-error';
import { readApiConfig } from '../../../config/config';
import { USERS_PER_ADDRESS_MINUTES } from '../../../config/rules';
import { REDIS } from '../../../infrastructure/redis/redis.module';
import { takePlace } from '../infrastructure/address-names';
import { MemoryAddressNames } from '../infrastructure/memory-address-names';

const WINDOW_MS = USERS_PER_ADDRESS_MINUTES * 60_000;

/** Without a login, one person can use many names. This limits the names per network address, if it is switched on. */
@Injectable()
export class UsersPerAddress {
  private readonly log = new Logger('UsersPerAddress');
  private readonly max = readApiConfig().maxUsersPerAddress;
  private readonly memory = new MemoryAddressNames(WINDOW_MS);

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Counts the name if it is new. Returns the refusal, or null if the request may go on. */
  async admit(address: string, userId: string): Promise<DomainError | null> {
    if (this.max === undefined) return null;
    let waitMs: number;
    try {
      waitMs = await takePlace(this.redis, address, userId, this.max, WINDOW_MS);
      this.memory.forgetOldAddresses(); // what is left from the last time without Redis
    } catch (error) {
      this.log.error(`Redis did not answer, so this API counts alone: ${error instanceof Error ? error.message : error}`);
      waitMs = this.memory.takePlace(address, userId, this.max);
    }
    if (waitMs <= 0) return null;
    const seconds = Math.ceil(waitMs / 1000);
    const message = `Too many different names from this network address. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
    return new DomainError('RATE_LIMITED', message, {}, seconds);
  }
}
