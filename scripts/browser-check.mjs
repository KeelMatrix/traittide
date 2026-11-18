import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({ options: { url: { type: 'string' } }, allowPositionals: true });
const env = { ...process.env };
if (values.url) env.TRAITTIDE_TEST_URL = new URL(values.url).href;
const child = spawnSync(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', ...positionals], { env, stdio: 'inherit' });
if (child.error) throw child.error;
process.exitCode = child.status ?? 1;
