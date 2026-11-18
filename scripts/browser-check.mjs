import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({ options: { url: { type: 'string' } }, allowPositionals: true });
mkdirSync('output', { recursive: true });
const directory = mkdtempSync(resolve('output', 'browser-'));
console.log(`Browser test artifacts: ${directory}`);
const env = { ...process.env };

function run(args) {
  const child = spawnSync(process.execPath, args, { env, stdio: 'inherit' });
  if (child.error) throw child.error;
  return child.status ?? 1;
}
function serverUrl(child) {
  return new Promise((resolveUrl, reject) => {
    const output = createInterface({ input: child.stdout });
    const timeout = setTimeout(() => done(new Error('Static server startup timed out.')), 10_000);
    function done(error, url) {
      clearTimeout(timeout);
      output.close();
      child.off('error', stopped);
      child.off('exit', stopped);
      if (error) reject(error);
      else resolveUrl(url);
    }
    function stopped() { done(new Error('Static server exited before opening its port.')); }
    child.once('error', stopped);
    child.once('exit', stopped);
    output.on('line', line => {
      if (line.startsWith('TraitTide at ')) done(null, line.slice('TraitTide at '.length));
    });
  });
}

let server;
try {
  if (values.url) env.TRAITTIDE_TEST_URL = new URL(values.url).href;
  else {
    const root = join(directory, 'dist');
    if (run(['node_modules/vite/bin/vite.js', 'build', '--base', '/traittide/', '--outDir', root]) !== 0) throw new Error('Browser test build failed.');
    server = spawn(process.execPath, ['scripts/serve.mjs', '--port', '0', '--base', '/traittide/', '--root', root],
      { stdio: ['ignore', 'pipe', 'inherit'] });
    env.TRAITTIDE_TEST_URL = await serverUrl(server);
  }
  process.exitCode = run(['node_modules/@playwright/test/cli.js', 'test', '--output', join(directory, 'results'), ...positionals]);
} finally { server?.kill(); }
