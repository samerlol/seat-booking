import { openOwnApi, type OwnApi } from './support/own-api';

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

describe('port 3000, the address of the page', () => {
  test('sends /api/ to an API', async () => {
    expect(await health('http://proxy:3000/api')).toMatchObject({
      status: 200,
      body: { instance: expect.stringMatching(/^api-[12]$/), database: 'up', redis: 'up' },
    });
  });

  test('sends everything else to Next.js', async () => {
    const response = await fetch('http://proxy:3000/', { signal: AbortSignal.timeout(5_000) });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('/_next/static/');
  });
});

describe('an API with its own links to Postgres and Redis', () => {
  let own: OwnApi;
  afterEach(() => own.close());

  test('is only ready once Redis is connected, even when that is slow', async () => {
    own = await openOwnApi(100); // slow, but under the 250 ms after which a Redis command counts as failed
    await own.start();
    expect(await health(own.url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'up' } });
  });

  test('starts without Redis', async () => {
    own = await openOwnApi();
    await own.redis.cut();
    await own.start();
    expect(await health(own.url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'down' } });
  });

  test('stays up when Redis goes down', async () => {
    own = await openOwnApi();
    await own.start();
    await own.redis.cut();
    expect(await health(own.url)).toMatchObject({ status: 200, body: { database: 'up', redis: 'down' } });
  });

  test('stays up when Postgres goes down', async () => {
    own = await openOwnApi();
    await own.start();
    await own.postgres.cut();
    expect(await health(own.url)).toMatchObject({ status: 200, body: { database: 'down', redis: 'up' } });
  });
});
