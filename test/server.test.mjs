import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, link, rm, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { request } from 'node:http';
import { parsePort, startPreview } from '../src/server.mjs';

async function fixture(t) {
  const base = await mkdtemp(join(await realpath(tmpdir()), 'voss-launch-preview-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const distDir = join(base, 'dist');
  await mkdir(distDir);
  await writeFile(join(distDir, 'index.html'), '<!doctype html><title>Fixture</title>');
  await writeFile(join(distDir, 'styles.css'), 'body { color: black; }');
  await writeFile(join(distDir, 'robots.txt'), 'User-agent: *\nAllow: /\n');
  await writeFile(join(distDir, 'sitemap.xml'), '<urlset></urlset>');
  await writeFile(join(base, 'private.txt'), 'NOT FOR PREVIEW');
  await writeFile(join(distDir, '.env'), 'PRIVATE=NOT_FOR_PREVIEW');
  return { base, distDir };
}
async function expectRejectedStartup(distDir) {
  // If a regression accepts an unsafe path, close the unexpected listener
  // before failing; a failed assertion must not leave the suite hanging.
  await assert.rejects(async () => {
    const unexpected = await startPreview({ distDir, port: 0 });
    unexpected.close();
    unexpected.closeAllConnections();
  }, /built dist/);
}

async function preview(t, distDir) {
  const server = await startPreview({ distDir, port: 0 });
  const sockets = new Set();
  const requests = new Set();
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  t.after(async () => {
    // Destroy both sides, including sockets opened by an assertion that failed
    // mid-request. closeAllConnections alone does not cover upgraded sockets.
    for (const req of requests) req.destroy();
    const closed = new Promise((done) => server.close(done));
    server.closeAllConnections();
    for (const socket of sockets) socket.destroy();
    let timer;
    try {
      await Promise.race([
        closed,
        new Promise((_, fail) => { timer = setTimeout(() => fail(new Error('Preview teardown exceeded deadline.')), 3_000); }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  });
  assert.equal(server.address().address, '127.0.0.1');
  return (path, method = 'GET', headers = {}) => new Promise((done, fail) => {
    // node:http preserves literal paths; fetch would normalize dot segments.
    // AbortSignal.timeout bounds DNS/connect/read, not just socket inactivity.
    const req = request({
      hostname: '127.0.0.1', port: server.address().port, path, method,
      headers: { connection: 'close', ...headers }, agent: false,
      signal: AbortSignal.timeout(5_000),
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.once('end', () => done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
      res.once('aborted', () => fail(new Error('Preview response aborted.')));
      res.once('error', fail);
      res.once('close', () => {
        if (!res.complete) fail(new Error('Preview response closed before completion.'));
      });
    });
    requests.add(req);
    req.once('close', () => requests.delete(req));
    req.once('error', fail);
    req.end();
  });
}

test('port parser defaults safely and validates configurable numeric range', () => {
  assert.equal(parsePort('0'), 0);
  assert.equal(parsePort('4173'), 4173);
  assert.equal(parsePort(65535), 65535);
  for (const value of ['', '00', ' 1', '1.2', '-1', '65536', 'abc', '1e2', null]) {
    assert.throws(() => parsePort(value), /port/i);
  }
});

test('preview requires a safe built index, listens on loopback, and allowlists static files', { timeout: 30_000 }, async (t) => {
  const { base, distDir } = await fixture(t);
  await expectRejectedStartup(join(base, 'absent'));
  const get = await preview(t, distDir);
  for (const [path, type, text] of [
    ['/', 'text/html', '<title>Fixture</title>'],
    ['/index.html', 'text/html', '<title>Fixture</title>'],
    ['/styles.css', 'text/css', 'color: black'],
    ['/robots.txt', 'text/plain', 'Allow: /'],
    ['/sitemap.xml', 'application/xml', '<urlset>'],
  ]) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.ok(res.headers['content-type'].startsWith(type));
    assert.match(res.headers['x-robots-tag'], /noindex/);
    assert.ok(res.body.includes(text));
    assert.match(res.headers['cache-control'], /no-store/);
    assert.match(res.headers['content-security-policy'], /script-src 'none'/);
    assert.match(res.headers['content-security-policy'], /style-src 'self'/);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['x-frame-options'], 'DENY');
    assert.equal(res.headers['referrer-policy'], 'no-referrer');
    assert.equal(res.headers.location, undefined);
  }
  assert.equal((await get('/llms.txt')).status, 404);
  await writeFile(join(distDir, 'llms.txt'), '# Fixture');
  assert.equal((await get('/llms.txt')).status, 404);
  const healthy = await get('/healthz');
  assert.equal(healthy.status, 200);
  assert.deepEqual(JSON.parse(healthy.body), { status: 'ok' });
  assert.match(healthy.headers['x-robots-tag'], /noindex/);
});

test('HEAD has full representation metadata without a body; methods are restricted', { timeout: 30_000 }, async (t) => {
  const { distDir } = await fixture(t);
  const get = await preview(t, distDir);
  for (const path of ['/', '/healthz', '/missing']) {
    const actual = await get(path);
    const head = await get(path, 'HEAD');
    assert.equal(head.status, actual.status);
    assert.equal(head.headers['content-length'], actual.headers['content-length']);
    assert.equal(head.body, '');
  }
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH']) {
    const res = await get('/', method);
    assert.equal(res.status, 405);
    assert.equal(res.headers.allow, 'GET, HEAD');
    assert.match(res.headers['x-robots-tag'], /noindex/);
  }
});

test('arbitrary paths, queries, traversal, percent escapes and absolute-form are denied without reflection', { timeout: 30_000 }, async (t) => {
  const { distDir } = await fixture(t);
  const get = await preview(t, distDir);
  const untrusted = await get('/', 'GET', { host: 'untrusted.example' });
  assert.equal(untrusted.status, 400);
  assert.equal(untrusted.body, 'Invalid request host.\n');
  assert.equal((await get('/', 'GET', { host: 'localhost' })).status, 200);
  for (const path of ['/.env', '/private.txt', '/src/server.mjs', '/unknown', '/styles.CSS']) {
    const r = await get(path);
    assert.equal(r.status, 404);
    assert.equal(r.body, 'Not found.\n');
  }
  for (const path of ['/../private.txt', '/./index.html', '/%2e%2e/private.txt', '/%252e%252e/private.txt', '/%69ndex.html',
    '/index.html?private=NOT_FOR_PREVIEW', '/index.html#fragment', '//localhost/index.html', '/\\index.html', 'http://127.0.0.1/index.html']) {
    const r = await get(path);
    assert.equal(r.status, 400, path);
    assert.equal(r.body, 'Invalid request target.\n');
    assert.match(r.headers['x-robots-tag'], /noindex/);
  }
});

const unavailableSymlink = (error) => ['EPERM', 'EACCES', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'].includes(error.code);

test('allowlisted file symlinks are never served', { timeout: 30_000 }, async (t) => {
  const { base, distDir } = await fixture(t);
  const get = await preview(t, distDir);
  await rm(join(distDir, 'sitemap.xml'));
  try {
    await symlink(join(base, 'private.txt'), join(distDir, 'sitemap.xml'), 'file');
  } catch (error) {
    if (!unavailableSymlink(error)) throw error;
    t.skip('Creating file symlinks is unavailable in this environment.');
    return;
  }
  assert.equal((await get('/sitemap.xml')).status, 404);
});

test('ancestor symlinks are rejected at startup', { timeout: 30_000 }, async (t) => {
  const { base, distDir } = await fixture(t);
  const linkedDir = join(base, 'linked-dist');
  try {
    await symlink(distDir, linkedDir, 'dir');
  } catch (error) {
    if (!unavailableSymlink(error)) throw error;
    t.skip('Creating directory symlinks is unavailable in this environment.');
    return;
  }
  await expectRejectedStartup(linkedDir);
});

test('hardlinks, oversized content and directories are never served', { timeout: 30_000 }, async (t) => {
  const { base, distDir } = await fixture(t);
  const get = await preview(t, distDir);
  await rm(join(distDir, 'sitemap.xml'));
  await link(join(base, 'private.txt'), join(distDir, 'sitemap.xml'));
  assert.equal((await get('/sitemap.xml')).status, 404);
  await rm(join(distDir, 'styles.css'));
  await mkdir(join(distDir, 'styles.css'));
  assert.equal((await get('/styles.css')).status, 404);
  await rm(join(distDir, 'robots.txt'));
  await writeFile(join(distDir, 'robots.txt'), Buffer.alloc(2 * 1024 * 1024 + 1));
  assert.equal((await get('/robots.txt')).status, 404);
});
