/**
 * Decides when to use a new Idempotency-Key. Each new attempt gets a new one. The old key is only used
 * again if we don't know what happened to the same request: no answer, a server error or a 429.
 */
export class Attempts {
  private open: { request: string; key: string } | null = null;

  keyFor(request: string): string {
    if (this.open?.request !== request) this.open = { request, key: newKey() };
    return this.open.key;
  }

  /** `status` is null if there was no answer. */
  finished(status: number | null): void {
    const unknown = status === null || status >= 500 || status === 429;
    if (!unknown) this.open = null;
  }
}

/** crypto.randomUUID() only exists on https and localhost. This also works on http://192.168.1.5:3000. */
function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
