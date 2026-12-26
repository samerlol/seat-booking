/**
 * The same limit as in sliding-window.ts, but only for this process. Used while Redis doesn't answer.
 * It is exact without a lock, because a function without `await` runs in one step.
 */
export class MemoryWindow {
  /** The times of each name's last accepted requests, oldest first. The name that was quiet the longest comes first. */
  private readonly names = new Map<string, number[]>();

  constructor(private readonly windowMs: number) {}

  /** Counts one request. Returns 0 if it is allowed, or how many milliseconds to wait. The clock never jumps. */
  takeTurn(name: string, limit: number, now = performance.now()): number {
    this.forgetOldNames(now);
    const times = this.names.get(name) ?? [];
    const oldest = times.at(-limit);
    if (oldest !== undefined && now - oldest < this.windowMs) return oldest + this.windowMs - now;
    this.names.delete(name); // so that it goes to the end of the map
    this.names.set(name, [...times, now].slice(-limit));
    return 0;
  }

  /** Otherwise every name ever seen would stay in memory. Stops at the first name that is still needed. */
  forgetOldNames(now = performance.now()): void {
    for (const [name, times] of this.names) {
      if (now - times.at(-1)! < this.windowMs) return;
      this.names.delete(name);
    }
  }

  get size(): number {
    return this.names.size;
  }
}
