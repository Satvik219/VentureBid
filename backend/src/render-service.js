import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const retryDelays = [1_000, 5_000, 15_000];
const shutdownDeadline = 25_000;
const backendDir = fileURLToPath(new URL('../', import.meta.url));

function runRenderService() {
  const children = new Set();
  let stopping = false;
  let workerRetries = 0;
  let workerRetry;
  let forceStop;

  function shutdown(code) {
    if (stopping) return;
    stopping = true;
    process.exitCode = code;
    clearTimeout(workerRetry);
    for (const child of children) child.kill('SIGTERM');
    if (children.size) {
      forceStop = setTimeout(() => {
        console.error('Render shutdown deadline exceeded');
        process.exitCode = 1;
        for (const child of children) child.kill('SIGKILL');
      }, shutdownDeadline);
      forceStop.unref();
    }
  }

  function start(name, args, onExit) {
    const child = spawn(process.execPath, args, { cwd: backendDir, stdio: 'inherit' });
    children.add(child);
    child.once('spawn', () => console.log(`Render ${name} process started (PID ${child.pid})`));
    child.once('error', (error) => console.error(`Render ${name} process error`, error.code));
    child.once('close', (code, signal) => {
      children.delete(child);
      if (stopping) {
        if (!children.size) clearTimeout(forceStop);
        return;
      }
      onExit(code, signal);
    });
  }

  function startWorker() {
    start('worker', ['--max-old-space-size=128', 'src/worker.js'], (code, signal) => {
      console.error('Render worker exited', { code, signal });
      const delay = retryDelays[workerRetries++];
      if (delay === undefined) {
        console.error('Worker restart limit reached. The API will continue serving requests.');
        return;
      }
      console.log(`Retrying Render worker in ${delay / 1_000}s`);
      workerRetry = setTimeout(startWorker, delay);
    });
  }

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => shutdown(0));
  }

  // Run Prisma directly so the supervisor can signal it without an intervening shell.
  const require = createRequire(import.meta.url);
  const manifest = require.resolve('prisma/package.json');
  const prismaCli = resolve(dirname(manifest), require(manifest).bin.prisma);
  start('migration', ['--max-old-space-size=160', prismaCli, 'migrate', 'deploy'], (code) => {
    if (code !== 0) {
      console.error('Database migrations failed. The Render service will exit.');
      shutdown(1);
      return;
    }
    start('API', ['--max-old-space-size=160', 'src/server.js'], (exitCode, signal) => {
      console.error('Render API exited', { code: exitCode, signal });
      shutdown(exitCode || 1);
    });
    if (process.env.RENDER_RUN_WORKER === 'false') {
      console.warn('Render worker disabled. Background jobs require a separate worker.');
    } else {
      startWorker();
    }
  });
}

if (process.env.VENTUREBID_RENDER_FREE === 'true') {
  runRenderService();
} else {
  await import('./server.js');
}
