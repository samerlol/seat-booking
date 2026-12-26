/**
 * The same limit as in address-names.ts, but only for this process. Used while Redis doesn't answer.
 * It is exact without a lock, because a function without `await` runs in one step.
 */
export class MemoryAddressNames {
  /** The names of each address with the time of their last request. In both maps, the last one used is at the end. */
  private readonly addresses = new Map<string, Map<string, number>>();

  constructor(private readonly windowMs: number) {}

  /** Returns 0 if the name may go on, or how many milliseconds until the oldest name leaves. The clock never jumps. */
  takePlace(address: string, name: string, limit: number, now = performance.now()): number {
    this.forgetOldAddresses(now);
    const names = this.addresses.get(address) ?? new Map<string, number>();
    for (const [oldName, time] of names) {
      if (now - time < this.windowMs) break;
      names.delete(oldName);
    }
    const [oldest] = names.values();
    if (oldest !== undefined && !names.has(name) && names.size >= limit) return oldest + this.windowMs - now;
    names.delete(name); // so that it goes to the end of the map
    names.set(name, now);
    this.addresses.delete(address);
    this.addresses.set(address, names);
    return 0;
  }

  /** Otherwise every address ever seen would stay in memory. Stops at the first address that is still needed. */
  forgetOldAddresses(now = performance.now()): void {
    for (const [address, names] of this.addresses) {
      if (now - [...names.values()].at(-1)! < this.windowMs) return;
      this.addresses.delete(address);
    }
  }

  get size(): number {
    return this.addresses.size;
  }
}
