import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const envFile = new URL('../backend/.env', import.meta.url);

function run(command, args, env) {
  const result = spawnSync(command, args, { env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? (result.signal === 'SIGINT' ? 130 : 1));
}

function npm(args, env) {
  run(process.execPath, [process.env.npm_execpath, ...args], env);
}

function localUrl(value, name, protocols) {
  const url = URL.parse(value ?? '');
  if (
    !url ||
    !protocols.includes(url.protocol) ||
    !['127.0.0.1', 'localhost'].includes(url.hostname)
  ) {
    throw new Error(`Set ${name} in backend/.env to the local Compose service.`);
  }
  return url;
}

function localConfig() {
  if (!existsSync(envFile)) {
    const template = readFileSync(new URL('../backend/.env.example', import.meta.url), 'utf8');
    const config = template
      .replace('127.0.0.1:5432', '127.0.0.1:55432')
      .replace('127.0.0.1:6379', '127.0.0.1:56379')
      .replace(
        /^(JWT_ACCESS_SECRET|JWT_REFRESH_SECRET)=.*$/gm,
        (_, key) => `${key}=${randomBytes(32).toString('hex')}`,
      );
    writeFileSync(envFile, config, { flag: 'wx', mode: 0o600 });
    console.log('Created backend/.env for local development.');
  }
  return parseEnv(readFileSync(envFile, 'utf8'));
}

try {
  const config = localConfig();
  const postgres = localUrl(config.DATABASE_URL, 'DATABASE_URL', ['postgresql:', 'postgres:']);
  const redis = localUrl(config.REDIS_URL, 'REDIS_URL', ['redis:']);
  const env = {
    ...process.env,
    ...config,
    NODE_ENV: 'development',
    // Local migration hamesha Compose database par chalegi, production direct URL par nahi.
    DIRECT_DATABASE_URL: '',
    POSTGRES_PORT: postgres.port || '5432',
    REDIS_PORT: redis.port || '6379',
    API_PROXY_TARGET: `http://127.0.0.1:${config.PORT || '4000'}`,
  };

  if (!existsSync(new URL('../node_modules/concurrently/package.json', import.meta.url))) {
    npm(['ci', '--include=dev'], env);
  }

  run('docker', ['compose', 'up', '-d', '--wait', 'postgres', 'redis'], env);
  npm(['run', 'db:generate'], env);
  npm(['run', 'db:deploy'], env);
  npm(
    [
      'exec',
      '--no',
      '--',
      'concurrently',
      '-k',
      '-n',
      'api,web,worker',
      'npm run dev -w backend',
      'npm run dev -w frontend',
      'npm run worker -w backend',
    ],
    env,
  );
} catch (error) {
  console.error(`Local startup failed. ${error.message}`);
  process.exitCode = 1;
}
