import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { openLink } from './breakable-link';

export type OwnApi = Awaited<ReturnType<typeof openOwnApi>>;

/** Prepares a separate API process with its own links to Postgres and Redis, so a test can break them. */
export async function openOwnApi(redisDelay = 0) {
  const postgres = await openLink('postgres', 5432);
  const redis = await openLink('redis', 6379, redisDelay);
  let api: ChildProcess | undefined;

  return {
    url: 'http://127.0.0.1:4100',
    postgres,
    redis,
    async start() {
      api = spawn('node', ['dist/main.api.js'], {
        env: {
          ...process.env,
          PORT: '4100',
          INSTANCE: 'api-test',
          DATABASE_URL: `postgres://seats:seats@127.0.0.1:${postgres.port}/seats`,
          REDIS_URL: `redis://127.0.0.1:${redis.port}`,
        },
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      for await (const line of api.stdout!) if (String(line).includes('API ready')) break;
    },
    async close() {
      await redis.cut(); // first, because an API with a frozen Redis would wait for it before it exits
      if (api && api.exitCode === null && api.signalCode === null) {
        api.kill();
        await once(api, 'exit');
      }
      await postgres.cut();
    },
  };
}
