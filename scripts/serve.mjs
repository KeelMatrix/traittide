import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, relative, isAbsolute, sep } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  host: { type: 'string', default: '127.0.0.1' },
  port: { type: 'string', default: '4173' },
  base: { type: 'string', default: process.env.TRAITTIDE_BASE ?? '/' },
  root: { type: 'string', default: 'dist' },
} });
const base = values.base;
if (!/^\/(?:[a-zA-Z0-9_-]+\/)*$/.test(base) || !/^\d+$/.test(values.port) || +values.port > 65535) {
  throw new Error('Use a slash-delimited base path and a valid port.');
}
const root = resolve(values.root);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8' };

const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (path === base.slice(0, -1) || (path === '/' && base !== '/')) {
      response.writeHead(308, { Location: base }).end();
      return;
    }
    if (!path.startsWith(base)) { response.writeHead(404).end(); return; }
    const file = resolve(root, path.slice(base.length) || 'index.html');
    const within = relative(root, file);
    if (!within || isAbsolute(within) || within === '..' || within.startsWith(`..${sep}`)) { response.writeHead(404).end(); return; }
    const entry = await stat(file).catch(() => undefined);
    if (!entry?.isFile()) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream',
      'Content-Length': entry.size, 'Cache-Control': within.startsWith(`assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache' });
    if (request.method === 'HEAD') { response.end(); return; }
    const stream = createReadStream(file);
    response.on('close', () => stream.destroy());
    stream.on('error', () => response.destroy());
    stream.pipe(response);
  } catch { if (!response.headersSent) response.writeHead(400).end(); else response.destroy(); }
});
server.listen(+values.port, values.host, () => console.log(`TraitTide at http://${values.host}:${server.address().port}${base}`));
