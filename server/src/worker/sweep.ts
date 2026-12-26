import { setTimeout as wait } from 'node:timers/promises';
import { Inject, Injectable, Logger, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import { Database } from '../infrastructure/database/database';
import { SectionRepository } from '../modules/events/infrastructure/section.repository';
import { ExpireHoldUseCase } from '../modules/holds/application/expire-hold.use-case';
import { HoldRepository, OVERDUE_HOLDS_AT_ONCE } from '../modules/holds/infrastructure/hold.repository';
import { IdempotencyRepository } from '../modules/idempotency/infrastructure/idempotency.repository';
import { ServeWaitlistUseCase } from '../modules/waitlist/application/serve-waitlist.use-case';

/** With the 5 jobs of the JobProcessor, a worker needs at most its 10 database connections: one for each item. */
const AT_ONCE = 5;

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

  /** Starts nothing new and waits for the items that are running. The database closes after this. */
  async beforeApplicationShutdown(): Promise<void> {
    this.stop.abort();
    await this.sweeps;
  }

  private async sweepForever(): Promise<void> {
    while (!this.stop.signal.aborted) {
      const more = await this.sweep().catch((error) => this.logFailure('sweep', error));
      if (!more) await wait(1_000, undefined, { signal: this.stop.signal }).catch(() => {});
    }
  }

  /** Returns true if there is probably more to do right now. */
  private async sweep(): Promise<boolean> {
    const holdIds = await this.holds.findOverdueHoldIds(this.db);
    const ended = await this.forEach(holdIds, 'expire hold', (holdId) => this.expireHold.execute(holdId));

    const sections = await this.sections.findSectionsToCheck(this.db);
    await this.forEach(sections, 'serve section', (section) => this.serveWaitlist.execute(section));

    await this.keys.deleteOldKeys(this.db);
    // If nothing worked, a pause is better than trying the same holds again at once.
    return holdIds.length === OVERDUE_HOLDS_AT_ONCE && ended > 0;
  }

  /**
   * Works on a few items at once, so a stuck one can't keep the others waiting. The order is random, because two
   * workers that go through the same list in the same order would wait for each other all the time.
   * One failure doesn't stop the rest. The work is still in Postgres, so the next sweep tries again.
   * Returns how many items worked.
   */
  private async forEach<T>(items: T[], what: string, work: (item: T) => Promise<void>): Promise<number> {
    const left = shuffle(items);
    let worked = 0;
    const workUntilEmpty = async () => {
      while (left.length > 0 && !this.stop.signal.aborted) {
        const item = left.pop()!;
        await work(item).then(
          () => worked++,
          (error) => this.logFailure(`${what} ${JSON.stringify(item)}`, error),
        );
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, workUntilEmpty));
    return worked;
  }

  private logFailure(what: string, error: unknown): void {
    this.log.error(`Could not ${what}: ${error instanceof Error ? error.message : error}`);
  }
}

function shuffle<T>(items: T[]): T[] {
  return items
    .map((item) => ({ item, place: Math.random() }))
    .sort((a, b) => a.place - b.place)
    .map(({ item }) => item);
}
