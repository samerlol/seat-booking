/**
 * The settings from the environment. This is the only file that reads process.env.
 * Each program reads its own settings first, so a missing or wrong one stops it before it connects to anything.
 * The numbers from the task's rules are not settings. They are in rules.ts.
 */
type Env = Record<string, string | undefined>;

/** For the API and the workers. */
export function readServiceConfig(env: Env = process.env) {
  return {
    instance: text(env, 'INSTANCE'),
    databaseUrl: url(env, 'DATABASE_URL', ['postgres', 'postgresql']),
    redisUrl: url(env, 'REDIS_URL', ['redis', 'rediss']),
  };
}

export function readApiConfig(env: Env = process.env) {
  return { ...readServiceConfig(env), port: port(env, 'PORT', 3000) };
}

export function readMigrateConfig(env: Env = process.env) {
  return {
    databaseUrl: url(env, 'DATABASE_URL', ['postgres', 'postgresql']), // the owner of the tables
    // The password for seats_app. If it is not set, the password stays as it is.
    appPassword: env.APP_DATABASE_PASSWORD === undefined ? undefined : text(env, 'APP_DATABASE_PASSWORD'),
  };
}

export function readLoadConfig(env: Env = process.env) {
  return { databaseUrl: url(env, 'DATABASE_URL', ['postgres', 'postgresql']), apiUrl: url(env, 'API_URL', ['http', 'https']) };
}

function text(env: Env, name: string): string {
  const value = env[name];
  if (!value?.trim()) throw new Error(`The setting ${name} is missing`);
  return value;
}

/** The message never contains the value, because it can hold a password. */
function url(env: Env, name: string, protocols: string[]): string {
  const value = text(env, name);
  const parsed = URL.canParse(value) ? new URL(value) : undefined;
  if (!parsed?.hostname || !protocols.includes(parsed.protocol.slice(0, -1))) {
    throw new Error(`The setting ${name} must be an address that starts with ${protocols[0]}://`);
  }
  return value;
}

function port(env: Env, name: string, ifNotSet: number): number {
  const value = env[name];
  if (value === undefined) return ifNotSet;
  if (!/^\d{1,5}$/.test(value) || Number(value) < 1 || Number(value) > 65_535) {
    throw new Error(`The setting ${name} must be a number from 1 to 65535`);
  }
  return Number(value);
}
