import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { Queue } from 'bullmq';
import { EXPIRE_HOLD, QUEUE } from './queue';
import { HOLD_MINUTES } from './rules';

/**
 * Adds jobs, always after the database commit. Nobody waits for the result: if a job is lost,
 * the workers find the work in Postgres within about a second.
 */
@Injectable()
export class Jobs implements OnApplicationShutdown {
  private readonly log = new Logger('Jobs');
  private readonly queue = new Queue(QUEUE, {
    // Fail at once when Redis is down. By default, add() would wait until Redis is back.
    connection: { url: process.env.REDIS_URL, enableOfflineQueue: false },
    defaultJobOptions: { removeOnComplete: true, removeOnFail: 100 },
  });

  constructor() {
    this.queue.on('error', (error) => this.log.error(error.message || String(error)));
  }

  expireHoldLater(holdId: string): void {
    this.queue
      .add(EXPIRE_HOLD, { holdId }, { delay: HOLD_MINUTES * 60_000 })
      .catch((error) => this.log.error(`No job for hold ${holdId}, the sweep will find it: ${error.message}`));
  }

  async onApplicationShutdown(): Promise<void> {
    await this.queue.close();
  }
}
