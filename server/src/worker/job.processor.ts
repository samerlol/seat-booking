import { Inject, Injectable, Logger, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import { Worker, type Job } from 'bullmq';
import { readServiceConfig } from '../config/config';
import { CHECK_WAITLIST, EXPIRE_HOLD, QUEUE, type JobData } from '../infrastructure/queue/job-names';
import { ExpireHoldUseCase } from '../modules/holds/application/expire-hold.use-case';
import { ServeWaitlistUseCase } from '../modules/waitlist/application/serve-waitlist.use-case';

type Handlers = { [Name in keyof JobData]: (data: JobData[Name]) => Promise<void> };

/** Runs the BullMQ jobs. They only make the work start sooner: the sweep finds whatever has no job. */
@Injectable()
export class JobProcessor implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly log = new Logger('Jobs');
  private worker!: Worker;

  /** A job name without a handler is a type error. */
  private readonly handlers: Handlers = {
    [EXPIRE_HOLD]: ({ holdId }) => this.expireHold.execute(holdId),
    [CHECK_WAITLIST]: (section) => this.serveWaitlist.execute(section),
  };

  constructor(
    @Inject(ExpireHoldUseCase) private readonly expireHold: ExpireHoldUseCase,
    @Inject(ServeWaitlistUseCase) private readonly serveWaitlist: ServeWaitlistUseCase,
  ) {}

  onApplicationBootstrap(): void {
    this.worker = new Worker(QUEUE, (job) => this.run(job), {
      connection: { url: readServiceConfig().redisUrl },
      concurrency: 5,
    });
    this.worker.on('error', (error) => this.log.error(error.message || String(error)));
    this.worker.on('failed', (job, error) => this.log.error(`Job ${job?.name} failed: ${error.message}`));
  }

  /** Takes no new jobs and waits for the running ones. The database closes after this. */
  async beforeApplicationShutdown(): Promise<void> {
    await this.worker.close();
  }

  private async run(job: Job): Promise<void> {
    const handler = this.handlers[job.name as keyof JobData];
    if (!handler) throw new Error('Unknown job');
    await handler(job.data);
  }
}
