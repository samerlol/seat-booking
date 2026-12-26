import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { openLink } from './support/breakable-link';

async function health(baseUrl: string) {
  const response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(5_000) });
  return { status: response.status, body: await response.json() };
}

describe('GET /health through the proxy', () => {
  const proxy = 'http://proxy:8080';

  test('shows that the database and Redis are up', async () => {
    expect(await health(proxy)).toMatchObject({ status: 200, body: { database: 'up', redis: 'up' } });
  });

  test('is answered by both API instances', async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 10; i++) seen.add((await health(proxy)).body.instance);
    expect([...seen].sort()).toEqual(['api-1', 'api-2']);
  });
});

describe('an API with its own links to Postgres and Redis', () => {
  const url = 'http://127.0.0.1:4100';
  let api: ChildProcess;
  let postgres: Awaited<ReturnType<typeof openLink>>;
  let redis: Awaited<ReturnType<typeof openLink>>;

  async function open(redisDelay = 0) {
    postgres = await openLink('postgres', 5432);
    redis = await openLink('redis', 6379, redisDelay);
  }

  async function startApi() {
    api = spawn('node', ['dist/api.js'], {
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
  }

  afterEach(async () => {
    if (api.exitCode === null && api.signalCode === null) {
      api.kill();
      await once(api, 'exit');
    }
    await Promise.all([postgres.cut(), redis.cut()]);
  });

  test('is only ready once Redis is connected, even when that is slow', async () => {
    await open(100); // slow, but under the 250 ms after which a Redis command counts as failed
    await startApi();
    expect(await health(url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'up' } });
  });

  test('starts without Redis', async () => {
    await open();
    await redis.cut();
    await startApi();
    expect(await health(url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'down' } });
  });

  test('stays up when Redis goes down', async () => {
    await open();
    await startApi();
    await redis.cut();
    expect(await health(url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'down' } });
  });

  test('stays up when Postgres goes down', async () => {
    await open();
    await startApi();
    await postgres.cut();
    expect(await health(url)).toMatchObject({ status: 200, body: { database: 'down', redis: 'up' } });
  });
});
