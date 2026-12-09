import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setTimeout } from 'node:timers/promises';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));

function run(command, args, quiet = false) {
  const result = spawnSync(command, args, { stdio: quiet ? 'pipe' : 'inherit', encoding: 'utf8' });
  if (result.error) throw new Error(`Could not run ${command}. Check that it is installed and available in PATH.`);
  return result;
}

function pnpm(...args) {
  // Windows npm installs pnpm as a .cmd shim. These arguments are fixed by this script.
  const result = process.platform === 'win32'
    ? run(process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'pnpm.cmd', ...args])
    : run('pnpm', args);
  if (result.status !== 0) throw new Error(`pnpm ${args.join(' ')} failed.`);
}

async function startDocker(port, create) {
  const container = port === 5433 ? 'booxury-pg' : `booxury-pg-${port}`;
  const info = run('docker', ['info', '--format', '{{.OSType}}'], true);
  if (info.status !== 0 || info.stdout.trim() !== 'linux') {
    throw new Error('Start Docker Desktop and select Linux containers.');
  }

  if (run('docker', ['inspect', '--type', 'container', container], true).status === 0) {
    if (run('docker', ['start', container]).status !== 0) {
      throw new Error(`Could not start ${container}. Check whether port ${port} is occupied.`);
    }
  } else {
    if (!create) throw new Error(`Container ${container} is missing. Run node setup-windows.mjs docker first.`);
    const result = run('docker', [
      'run', '-d', '--name', container, '-p', `127.0.0.1:${port}:5432`,
      '-v', `${container}-data:/var/lib/postgresql/data`,
      '-e', 'POSTGRES_DB=booxury', '-e', 'POSTGRES_USER=booxury',
      '-e', 'POSTGRES_PASSWORD=booxury_dev', 'docker.io/library/postgres:16-alpine',
    ]);
    if (result.status !== 0) throw new Error(`Could not create ${container}. If port ${port} is occupied, use a free BOOXURY_DB_PORT.`);
  }

  const published = run('docker', ['port', container, '5432/tcp'], true);
  if (published.status !== 0 || !published.stdout.trim().split(/\r?\n/).some(address => address.endsWith(`:${port}`))) {
    throw new Error(`${container} does not publish PostgreSQL on port ${port}.`);
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    if (run('docker', ['exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'booxury', '-d', 'booxury'], true).status === 0) return;
    await setTimeout(1000);
  }
  throw new Error(`PostgreSQL did not become ready. Inspect it with docker logs ${container}.`);
}

async function main() {
  const [action, database, ...extra] = process.argv.slice(2);
  const starting = action === 'start';
  const mode = starting ? database : action;
  if (!['docker', 'native'].includes(mode) || extra.length || (!starting && database)) {
    throw new Error('Usage: node setup-windows.mjs docker|native, or node setup-windows.mjs start docker|native');
  }

  const rootEnvExists = existsSync('.env');
  if (starting && !rootEnvExists) throw new Error('Run setup before starting the app.');
  if (rootEnvExists) process.loadEnvFile('.env');

  const configuredUrl = process.env.DATABASE_URL;
  if (mode === 'native' && !configuredUrl) {
    throw new Error('Set DATABASE_URL to your Windows PostgreSQL database first.');
  }
  if (mode === 'docker') {
    const url = configuredUrl ? new URL(configuredUrl) : undefined;
    const configuredPort = url ? Number(url.port || 5432) : undefined;
    const port = Number(process.env.BOOXURY_DB_PORT || configuredPort || 5433);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('BOOXURY_DB_PORT must be an integer between 1 and 65535.');
    }
    if (url && (!['127.0.0.1', 'localhost'].includes(url.hostname) || configuredPort !== port || url.pathname !== '/booxury')) {
      throw new Error('DATABASE_URL must use the local booxury database and match BOOXURY_DB_PORT, or use native mode for your own database.');
    }
    process.env.DATABASE_URL ||= `postgresql://booxury:booxury_dev@127.0.0.1:${port}/booxury`;
    await startDocker(port, !starting);
  }

  const webPackage = JSON.parse(readFileSync('apps/web/package.json', 'utf8'));
  const webPort = /(?:--port|-p)[\s=]+(\d+)/.exec(webPackage.scripts.dev)?.[1] || '3000';
  const webUrl = `http://localhost:${webPort}`;
  const apiUrl = 'http://localhost:3001';
  if (starting) {
    console.log(`Booxury: ${process.env.NEXTAUTH_URL || webUrl}`);
    pnpm('dev');
    return;
  }

  const secret = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  if (rootEnvExists && !secret) throw new Error('Fill AUTH_SECRET and NEXTAUTH_SECRET in .env before retrying.');
  const values = {
    AUTH_SECRET: process.env.AUTH_SECRET || secret || randomBytes(32).toString('hex'),
    NEXTAUTH_URL: process.env.NEXTAUTH_URL || webUrl,
    NEXTAUTH_API_URL: process.env.NEXTAUTH_API_URL || apiUrl,
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || apiUrl,
  };
  values.NEXTAUTH_SECRET = process.env.NEXTAUTH_SECRET || values.AUTH_SECRET;
  const formatEnv = (entries) => Object.entries(entries).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join('\n') + '\n';
  if (!rootEnvExists) writeFileSync('.env', formatEnv({ DATABASE_URL: process.env.DATABASE_URL, ...values }), { flag: 'wx', mode: 0o600 });
  if (!existsSync('apps/web/.env')) writeFileSync('apps/web/.env', formatEnv(values), { flag: 'wx', mode: 0o600 });
  Object.assign(process.env, values);

  pnpm('install', '--frozen-lockfile');
  pnpm('--filter', '@booxury/database', 'generate');
  pnpm('--filter', '@booxury/database', 'migrate:deploy');
  pnpm('db:seed');
  pnpm('--filter', '@booxury/database', 'demo:seed');
  console.log(`Setup complete. Run node setup-windows.mjs start ${mode}, then open ${values.NEXTAUTH_URL}.`);
}

main().catch(error => {
  console.error(error.code === 'ERR_INVALID_URL' ? 'DATABASE_URL is invalid.' : error.message);
  process.exitCode = 1;
});
