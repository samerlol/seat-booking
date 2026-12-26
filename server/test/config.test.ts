import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readApiConfig, readLoadConfig, readMigrateConfig, readServiceConfig } from '../src/config/config';

const run = promisify(execFile);

const ALL = {
  INSTANCE: 'api-1',
  PORT: '4100',
  DATABASE_URL: 'postgres://seats:secret@postgres:5432/seats',
  REDIS_URL: 'redis://redis:6379',
  API_URL: 'http://proxy:8080',
};

describe('the settings of each program', () => {
  test('are read from the environment', () => {
    const service = { instance: 'api-1', databaseUrl: ALL.DATABASE_URL, redisUrl: ALL.REDIS_URL };
    expect(readServiceConfig(ALL)).toEqual(service);
    expect(readApiConfig(ALL)).toEqual({ ...service, port: 4100 });
    expect(readMigrateConfig(ALL)).toEqual({ databaseUrl: ALL.DATABASE_URL });
    expect(readLoadConfig(ALL)).toEqual({ databaseUrl: ALL.DATABASE_URL, apiUrl: ALL.API_URL });
  });

  test('the password for seats_app is optional, but not empty', () => {
    expect(readMigrateConfig({ ...ALL, APP_DATABASE_PASSWORD: 'secret' }).appPassword).toBe('secret');
    expect(() => readMigrateConfig({ ...ALL, APP_DATABASE_PASSWORD: '' })).toThrow('The setting APP_DATABASE_PASSWORD is missing');
  });

  test('the port is 3000 if nothing else is set', () => {
    expect(readApiConfig({ ...ALL, PORT: undefined }).port).toBe(3000);
  });

  test('the limit of names per address is off if it is not set or empty', () => {
    expect(readApiConfig(ALL).maxUsersPerAddress).toBeUndefined();
    expect(readApiConfig({ ...ALL, MAX_USERS_PER_ADDRESS: '' }).maxUsersPerAddress).toBeUndefined();
    expect(readApiConfig({ ...ALL, MAX_USERS_PER_ADDRESS: '20' }).maxUsersPerAddress).toBe(20);
  });

  test('a program does not ask for settings that it never uses', () => {
    expect(() => readMigrateConfig({ DATABASE_URL: ALL.DATABASE_URL })).not.toThrow();
    expect(() => readLoadConfig({ DATABASE_URL: ALL.DATABASE_URL, API_URL: ALL.API_URL })).not.toThrow();
  });

  test.each([
    [readServiceConfig, 'INSTANCE'],
    [readServiceConfig, 'DATABASE_URL'],
    [readServiceConfig, 'REDIS_URL'],
    [readMigrateConfig, 'DATABASE_URL'],
    [readLoadConfig, 'API_URL'],
  ])('%p: a missing or empty %s is refused by name', (read, name) => {
    for (const value of [undefined, '', '  ']) {
      expect(() => read({ ...ALL, [name]: value })).toThrow(`The setting ${name} is missing`);
    }
  });

  test.each([
    ['DATABASE_URL', 'postgres:5432/seats'],
    ['DATABASE_URL', 'mysql://seats:secret@postgres/seats'],
    ['REDIS_URL', 'redis:6379'],
    ['REDIS_URL', 'http://redis:6379'],
    ['PORT', '0'],
    ['PORT', '70000'],
    ['PORT', '80a'],
    ['PORT', ''],
    ['MAX_USERS_PER_ADDRESS', '0'],
    ['MAX_USERS_PER_ADDRESS', '-1'],
    ['MAX_USERS_PER_ADDRESS', '2.5'],
    ['MAX_USERS_PER_ADDRESS', 'off'],
  ])('a wrong %s is refused by name: %s', (name, value) => {
    expect(() => readApiConfig({ ...ALL, [name]: value })).toThrow(`The setting ${name} must be`);
  });

  test('the message does not contain the value, because it can hold a password', () => {
    expect(() => readApiConfig({ ...ALL, DATABASE_URL: 'mysql://seats:secret@postgres/seats' })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('secret') }),
    );
  });
});

test.each(['main.api', 'main.worker', 'main.migrate'])('%s stops at once and says which setting is missing', async (program) => {
  // If the check is ever lost, the clients would try their default ports. Port 1 makes sure that they reach nothing.
  const env = { PATH: process.env.PATH, INSTANCE: 'config-test', REDIS_URL: 'redis://127.0.0.1:1', PGPORT: '1' };
  const failed = await run('node', [`dist/${program}.js`], { env, timeout: 10_000 }).catch((error) => error);
  expect(failed).toMatchObject({ code: 1 });
  expect(failed.stdout + failed.stderr).toContain('The setting DATABASE_URL is missing');
});
