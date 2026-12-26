import type { Problem } from './problems.ts';

/** `status` is null if there was no answer at all. */
export type Answer<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number | null; problem: Problem };

const TIMEOUT_MS = 10_000; // otherwise one lost answer would stop the updates for good

/** Sends one request as this user. Next.js passes /api/... on to the API (see next.config.ts). */
export async function call<T>(
  user: string,
  method: string,
  path: string,
  { body, key }: { body?: object; key?: string } = {},
): Promise<Answer<T>> {
  // Browsers refuse Arabic letters in a header, so the name is percent-encoded. The API decodes it.
  const headers: Record<string, string> = { 'X-User-Id': encodeURIComponent(user) };
  if (body) headers['Content-Type'] = 'application/json';
  if (key) headers['Idempotency-Key'] = key;
  try {
    const response = await fetch(`/api${path}`, {
      method,
      headers,
      body: body && JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = await response.json().catch(() => null); // a 204 has no body, and a proxy error is not JSON
    if (response.ok) return { ok: true, status: response.status, data };
    const problem: Problem = {
      code: data?.error?.code ?? 'INTERNAL_ERROR',
      unavailable: data?.error?.unavailable,
      // A 503 has a Retry-After too, but its message must not disappear after 2 seconds.
      waitSeconds: (response.status === 429 && Number(response.headers.get('Retry-After'))) || undefined,
    };
    return { ok: false, status: response.status, problem };
  } catch {
    return { ok: false, status: null, problem: { code: 'NO_ANSWER' } };
  }
}
