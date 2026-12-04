import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const root = process.argv[2] ?? 'dist';
const port = Number.parseInt(process.argv[3] ?? '4177', 10);
const host = process.env.SERVE_HOST;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

const server = createServer(async (req, res) => {
  const pathname = (req.url ?? '/').split('?')[0] || '/';
  const requested = pathname === '/' ? '/index.html' : pathname;
  const target = normalize(join(root, requested));
  if (!target.startsWith(normalize(root))) {
    res.writeHead(403).end('forbidden');
    return;
  }
  try {
    const info = await stat(target);
    const body = await readFile(info.isDirectory() ? join(target, 'index.html') : target);
    res.writeHead(200, { 'content-type': MIME[extname(target)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    const index = await readFile(join(root, 'index.html'));
    res.writeHead(200, { 'content-type': MIME['.html'] });
    res.end(index);
  }
});

const onListening = () => {
  process.stdout.write(`static server listening on port ${port}, root ${root}\n`);
};

if (host) server.listen(port, host, onListening);
else server.listen(port, onListening);
