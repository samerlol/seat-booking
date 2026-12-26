import { setTimeout as wait } from 'node:timers/promises';
import { Inject, Injectable, Logger, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import { Worker, type Job } from 'bullmq';
import { DataSource } from 'typeorm';
import { readServiceConfig } from '../config/config';
import { expireHold, type Section } from '../modules/holds/application/end-hold';
import { Jobs } from '../infrastructure/queue/job-queue';
import { CHECK_WAITLIST, EXPIRE_HOLD, QUEUE } from '../infrastructure/queue/job-names';
import { serveWaitlist } from '../modules/waitlist/application/serve-waitlist';

/**
 * Finds work in two ways. BullMQ jobs make it fast. The sweep makes it certain: every second it looks
 * in Postgres for work that has no job, for example after a crash or while Redis is down.
 */
@Injectable()
export class Background implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly log = new Logger('Background');
  private readonly stop = new AbortController();
  private jobs!: Worker;
  private sweeps!: Promise<void>;

  constructor(
    @Inject(DataSource) private readonly db: DataSource,
    @Inject(Jobs) private readonly newJobs: Jobs,
  ) {}

  onApplicationBootstrap(): void {
    this.jobs = new Worker(QUEUE, (job) => this.runJob(job), {
      connection: { url: readServiceConfig().redisUrl },
      concurrency: 5,
    });
    this.jobs.on('error', (error) => this.log.error(error.message || String(error)));
    this.jobs.on('failed', (job, error) => this.log.error(`Job ${job?.name} failed: ${error.message}`));
    this.sweeps = this.sweepForever();
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.stop.abort();
    await Promise.all([this.jobs.close(), this.sweeps]);
  }

  private async runJob(job: Job): Promise<void> {
    if (job.name === EXPIRE_HOLD) return this.expire(job.data.holdId);
    if (job.name === CHECK_WAITLIST) return serveWaitlist(this.db, this.newJobs, job.data);
    throw new Error('Unknown job');
  }

  private async expire(holdId: string): Promise<void> {
    this.newJobs.serveWaitlistSoon(await expireHold(this.db, holdId));
  }

  private async sweepForever(): Promise<void> {
    while (!this.stop.signal.aborted) {
      await this.attempt('sweep', () => this.sweep());
      await wait(1_000, undefined, { signal: this.stop.signal }).catch(() => {});
    }
  }

  private async sweep(): Promise<void> {
    const overdue: { id: string }[] = await this.db.query(
      `SELECT id FROM holds WHERE status = 'active' AND expires_at <= clock_timestamp() ORDER BY expires_at LIMIT 100`,
    );
    for (const { id } of overdue) await this.attempt(`expire hold ${id}`, () => this.expire(id));

    const sections: Section[] = await this.db.query(
      `SELECT event_id AS "eventId", section FROM sections WHERE needs_check`,
    );
    for (const section of sections) {
      await this.attempt(`serve section ${section.section}`, () => serveWaitlist(this.db, this.newJobs, section));
    }
  }

  /** One failure must not stop the rest. The work is still in Postgres, so the next sweep tries again. */
  private async attempt(what: string, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.log.error(`Could not ${what}: ${error instanceof Error ? error.message : error}`);
    }
  }
}
