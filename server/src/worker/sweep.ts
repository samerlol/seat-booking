import { setTimeout as wait } from 'node:timers/promises';
import { Inject, Injectable, Logger, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import { Database } from '../infrastructure/database/database';
import { SectionRepository } from '../modules/events/infrastructure/section.repository';
import { ExpireHoldUseCase } from '../modules/holds/application/expire-hold.use-case';
import { HoldRepository } from '../modules/holds/infrastructure/hold.repository';
import { IdempotencyRepository } from '../modules/idempotency/infrastructure/idempotency.repository';
import { ServeWaitlistUseCase } from '../modules/waitlist/application/serve-waitlist.use-case';

/**
 * Makes sure that no work is lost (R10). Jobs make it fast, but a job can get lost. So every second this looks
 * in Postgres for work that has no job, for example after a crash or while Redis is down.
 */
@Injectable()
export class Sweep implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly log = new Logger('Sweep');
  private readonly stop = new AbortController();
  private sweeps!: Promise<void>;

  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(HoldRepository) private readonly holds: HoldRepository,
    @Inject(SectionRepository) private readonly sections: SectionRepository,
    @Inject(IdempotencyRepository) private readonly keys: IdempotencyRepository,
    @Inject(ExpireHoldUseCase) private readonly expireHold: ExpireHoldUseCase,
    @Inject(ServeWaitlistUseCase) private readonly serveWaitlist: ServeWaitlistUseCase,
  ) {}

  onApplicationBootstrap(): void {
    this.sweeps = this.sweepForever();
  }

  /** Waits for the sweep that is running. The database closes after this. */
  async beforeApplicationShutdown(): Promise<void> {
    this.stop.abort();
    await this.sweeps;
  }

  private async sweepForever(): Promise<void> {
    while (!this.stop.signal.aborted) {
      await this.attempt('sweep', () => this.sweep());
      await wait(1_000, undefined, { signal: this.stop.signal }).catch(() => {});
    }
  }

  private async sweep(): Promise<void> {
    for (const holdId of await this.holds.findOverdueHoldIds(this.db)) {
      await this.attempt(`expire hold ${holdId}`, () => this.expireHold.execute(holdId));
    }
    for (const section of await this.sections.findSectionsToCheck(this.db)) {
      await this.attempt(`serve section ${section.section}`, () => this.serveWaitlist.execute(section));
    }
    await this.attempt('delete old idempotency keys', () => this.keys.deleteOldKeys(this.db));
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
