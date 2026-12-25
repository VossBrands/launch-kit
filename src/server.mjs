import { createServer } from 'node:http';
import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { dirname, join, parse, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_DIRECTORY = fileURLToPath(new URL('../dist/', import.meta.url));
const LOOPBACK = '127.0.0.1';
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const routes = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/robots.txt', ['robots.txt', 'text/plain; charset=utf-8']],
  ['/sitemap.xml', ['sitemap.xml', 'application/xml; charset=utf-8']],
]);

const headers = Object.freeze({
  'content-security-policy': "default-src 'none'; style-src 'self'; script-src 'none'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'x-robots-tag': 'noindex, nofollow, noarchive',
  'cache-control': 'no-store',
  'cross-origin-resource-policy': 'same-origin',
});

export function parsePort(raw = process.env.PORT ?? '4173') {
  if (!/^(?:0|[1-9]\d{0,4})$/.test(String(raw))) throw new Error('Invalid preview port.');
  const port = Number(raw);
  if (port > 65535) throw new Error('Invalid preview port.');
  return port;
}

function safePath(raw) {
  if (typeof raw !== 'string' || !raw ||
      (process.platform === 'win32' && (/^[\\/]{2}/.test(raw) || raw.replace(/^[a-z]:/i, '').includes(':')))) {
    throw new Error('Unsafe preview directory.');
  }
  return resolve(raw);
}

async function requireRegularPath(path) {
  const { root } = parse(path);
  let cursor = path;
  // Walk each ancestor; a symlink directory could otherwise expose arbitrary
  // files under our allowlisted names. Use lstat, not stat.
  let leaf;
  while (cursor !== root) {
    const info = await lstat(cursor);
    if (info.isSymbolicLink()) throw new Error('Unsafe preview file.');
    if (!leaf) {
      if (!info.isFile() || info.nlink !== 1 || info.size > MAX_FILE_BYTES) throw new Error('Unsafe preview file.');
      leaf = info;
    } else if (!info.isDirectory()) {
      throw new Error('Unsafe preview directory.');
    }
    cursor = dirname(cursor);
  }
  return leaf;
}

function sameFile(a, b) {
  return a.dev === b.dev && a.ino === b.ino && a.nlink === b.nlink && a.size === b.size &&
    a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs;
}

async function readStatic(directory, filename) {
  const path = join(directory, filename); // filename comes from constant map only
  const initial = await requireRegularPath(path);
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || opened.nlink !== 1 || !sameFile(initial, opened) || !sameFile(opened, await requireRegularPath(path))) {
      throw new Error('Unsafe preview file.');
    }
    const buffer = Buffer.alloc(opened.size + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== opened.size || !sameFile(opened, await handle.stat()) ||
        !sameFile(opened, await requireRegularPath(path))) {
      throw new Error('Unsafe preview file.');
    }
    return buffer.subarray(0, offset);
  } finally {
    await handle.close();
  }
}

function respond(req, res, status, body, type = 'text/plain; charset=utf-8', extra = {}) {
  const data = Buffer.isBuffer(body) ? body : Buffer.from(body);
  res.writeHead(status, {
    ...headers, ...extra, 'content-type': type, 'content-length': data.length,
  });
  res.end(req.method === 'HEAD' ? undefined : data);
}

function validTarget(target) {
  // No percent-decoding, path normalization, query extraction or URL parsing
  // occurs. Exact ASCII origin-form paths only.
  return typeof target === 'string' && target.startsWith('/') &&
    !target.startsWith('//') && /^[\x21-\x7e]+$/.test(target) &&
    !/[\\?#%]/.test(target) && !target.split('/').some((part) => part === '.' || part === '..');
}

export function createPreviewHandler({ distDir = DEFAULT_DIRECTORY } = {}) {
  const directory = safePath(distDir);
  return async function previewHandler(req, res) {
    // Reject untrusted Host values even on loopback (DNS rebinding defense).
    if (typeof req.headers.host !== 'string' || !/^(?:127\.0\.0\.1|localhost)(?::[0-9]{1,5})?$/i.test(req.headers.host)) {
      respond(req, res, 400, 'Invalid request host.\n');
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      respond(req, res, 405, 'Method not allowed.\n', undefined, { allow: 'GET, HEAD' });
      return;
    }
    if (!validTarget(req.url)) {
      respond(req, res, 400, 'Invalid request target.\n');
      return;
    }
    if (req.url === '/healthz') {
      respond(req, res, 200, '{"status":"ok"}\n', 'application/json; charset=utf-8');
      return;
    }
    const entry = routes.get(req.url);
    if (!entry) {
      respond(req, res, 404, 'Not found.\n');
      return;
    }
    let content;
    try {
      content = await readStatic(directory, entry[0]);
    } catch {
      // Hide filesystem paths, permissions, and existence of unsafe files.
      if (!res.destroyed) respond(req, res, 404, 'Not found.\n');
      return;
    }
    if (!res.destroyed) respond(req, res, 200, content, entry[1]);
  };
}

export async function startPreview({ distDir = DEFAULT_DIRECTORY, port = parsePort() } = {}) {
  const directory = safePath(distDir);
  const listenPort = parsePort(port);
  try {
    await readStatic(directory, 'index.html');
  } catch {
    throw new Error('Preview requires a safe built dist/index.html.');
  }
  const createHandler = createPreviewHandler({ distDir: directory });
  const server = createServer({
    maxHeaderSize: 8 * 1024, requestTimeout: 10_000, headersTimeout: 5_000,
    keepAliveTimeout: 1_000,
  }, (req, res) => {
    createHandler(req, res).catch(() => {
      if (!res.headersSent && !res.destroyed) respond(req, res, 500, 'Preview unavailable.\n');
      else res.destroy();
    });
  });
  // Node's parser may handle malformed targets before our HTTP handler. Close
  // rather than reflect parser diagnostics or raw input.
  server.on('clientError', (_error, socket) => socket.destroy());
  await new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(listenPort, LOOPBACK, () => {
      server.removeListener('error', fail);
      ok();
    });
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const server = await startPreview();
    process.stdout.write(`Preview listening at http://${LOOPBACK}:${server.address().port}\n`);
  } catch {
    process.stderr.write('Preview could not start. Build dist first and check the port.\n');
    process.exitCode = 1;
  }
}
