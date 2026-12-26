import { setTimeout as pause } from 'node:timers/promises';

/** Looks at a condition until it is true. Fails with the last thing it saw. */
export async function waitUntil(what: string, look: () => Promise<{ done: boolean; saw: unknown }>): Promise<void> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const { done, saw } = await look();
    if (done) return;
    if (Date.now() > deadline) throw new Error(`Waited 10 seconds for: ${what}. Last seen: ${JSON.stringify(saw)}`);
    await pause(5); // between two looks at the condition
  }
}
