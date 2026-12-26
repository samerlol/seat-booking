import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { Queue } from 'bullmq';
import type { Section } from '../../modules/holds/application/end-hold';
import { CHECK_WAITLIST, EXPIRE_HOLD, QUEUE } from './job-names';
import { readServiceConfig } from '../../config/config';
import { HOLD_MINUTES } from '../../config/rules';

/**
 * Adds jobs, always after the database commit. Nobody waits for the result: if a job is lost,
 * the workers find the work in Postgres within about a second.
 */
@Injectable()
export class Jobs implements OnApplicationShutdown {
  private readonly log = new Logger('Jobs');
  private readonly queue = new Queue(QUEUE, {
    // Fail at once when Redis is down. By default, add() would wait until Redis is back.
    connection: { url: readServiceConfig().redisUrl, enableOfflineQueue: false },
    defaultJobOptions: { removeOnComplete: true, removeOnFail: 100 },
  });

  constructor() {
    this.queue.on('error', (error) => this.log.error(error.message || String(error)));
  }

  expireHoldLater(holdId: string): void {
    this.add(EXPIRE_HOLD, { holdId }, HOLD_MINUTES * 60_000);
  }

  serveWaitlistSoon(sections: Section[]): void {
    for (const section of sections) this.add(CHECK_WAITLIST, section);
  }

  private add(name: string, data: object, delay = 0): void {
    this.queue
      .add(name, data, { delay })
      .catch((error) => this.log.error(`No ${name} job, the sweep will find the work: ${error.message}`));
  }

  async onApplicationShutdown(): Promise<void> {
    await this.queue.close();
  }
}
