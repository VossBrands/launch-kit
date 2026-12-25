import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const fixtures = new Map();

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'launch-kit-test-'));
  const state = {stop: null};
  fixtures.set(dir, state);
  // Use a single ordered teardown instead of independent after hooks:
  // Windows may hold an open file until the preview subprocess has closed.
  t.after(async () => {
    try {
      if (state.stop) await state.stop();
    } finally {
      fixtures.delete(dir);
      await fs.rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
    }
  });
  // Explicit fixture copy: never copy .git, node_modules, generated outputs,
  // untracked credentials or external files.
  for (const name of ['package.json', 'site.config.json', 'src', 'scripts']) {
    await fs.cp(path.join(root, name), path.join(dir, name), { recursive: true });
  }
  return dir;
}

function execute(dir, args) {
  const result = spawnSync(process.execPath, args, {
    cwd: dir, encoding: 'utf8', timeout: 15_000, maxBuffer: 1_000_000,
  });
  assert.ifError(result.error);
  return result;
}

async function preview(_t, dir) {
  const state = fixtures.get(dir);
  assert.ok(state, 'Preview requires an isolated fixture.');
  assert.equal(state.stop, null, 'Fixture already has a preview process.');
  const child = spawn(process.execPath, ['src/server.mjs'], {
    cwd: dir, env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  // Register immediately; neither an early process exit nor a launch error
  // should race a later teardown listener. close also confirms stdio is done.
  const closed = new Promise((resolve) => child.once('close', resolve));
  state.stop = async () => {
    let timeout;
    try {
      if (child.exitCode == null && child.signalCode == null) child.kill('SIGKILL');
      await Promise.race([closed, new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Preview process did not close during teardown.')), 5_000);
      })]);
    } finally {
      clearTimeout(timeout);
      child.stdout.destroy();
      child.stderr.destroy();
      child.unref();
    }
  };

  return await new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => finish(new Error('Preview process did not report its loopback port.')), 10_000);
    function finish(err, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err); else resolve(value);
    }
    child.once('error', finish);
    child.once('exit', () => finish(new Error('Preview process exited before readiness: ' + stderr.slice(0, 300))));
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr = (stderr + chunk).slice(-4096); });
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      if (settled) return;
      stdout = (stdout + chunk).slice(-4096);
      const match = /Preview listening at http:\/\/127\.0\.0\.1:(\d+)/.exec(stdout);
      if (match) finish(null, Number(match[1]));
    });
  });
}

function request(port, rawPath, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port, path: rawPath, method, timeout: 3_000, agent: false,
    }, (res) => {
      res.setEncoding('utf8');
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('error', reject);
      res.on('end', () => resolve({status: res.statusCode, headers: res.headers, body}));
    });
    req.on('timeout', () => req.destroy(new Error('Preview request timed out.')));
    req.on('error', reject);
    req.end();
  });
}

function build(dir) {
  const result = execute(dir, ['scripts/build.mjs']);
  assert.equal(result.status, 0, result.stderr.slice(0, 1000));
  return result;
}

async function builtFiles(dir) {
  return fs.readdir(path.join(dir, 'dist'));
}

async function readBuilt(dir, name) {
  return fs.readFile(path.join(dir, 'dist', name), 'utf8');
}

test('real default build produces a discovery-disabled-by-default, self-contained landing', async (t) => {
  const dir = await fixture(t);
  build(dir);
  const files = await builtFiles(dir);
  assert.ok(files.includes('index.html'));
  assert.ok(files.includes('styles.css'));
  assert.ok(files.includes('robots.txt'));
  assert.ok(!files.includes('sitemap.xml'));
  const page = await readBuilt(dir, 'index.html');
  const css = await readBuilt(dir, 'styles.css');
  const robots = await readBuilt(dir, 'robots.txt');
  assert.match(page, /<title>[^<]+<\/title>/i);
  assert.match(page, /<h1(?:\s[^>]*)?>/i);
  assert.match(page, /<meta\b[^>]*\bname=["']robots["'][^>]*\bcontent=["'][^"']*noindex/i);
  assert.match(robots, /^Disallow:\s*\/\s*$/mi);
  assert.doesNotMatch(robots, /^Sitemap:/mi);
  assert.doesNotMatch(page, /<link\b[^>]*\brel=["']canonical["']/i);
  assert.match(page, /\b(?:href)=["'](?:\.\/|\/)?styles\.css["']/i);
  assert.ok(css.length > 200);
  // External navigation may be intentional; resource loads must remain local.
  assert.doesNotMatch(page, /\bsrc=["'](?:https?:)?\/\//i);
  assert.doesNotMatch(page, /<link\b[^>]*(?:https?:)?\/\//i);
  assert.doesNotMatch(css, /(?:url\(\s*["']?(?:https?:)?\/\/|@import\b)/i);
  assert.doesNotMatch(page + css + robots, /(?:github_pat_|gh[pousr]_[A-Za-z0-9_]{25,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|AKIA[A-Z0-9]{16})/);
});

test('real preview CLI differentiates allowed files, HTTP methods, invalid paths, and health', async (t) => {
  const dir = await fixture(t);
  build(dir);
  const port = await preview(t, dir);
  const home = await request(port, '/');
  assert.equal(home.status, 200);
  assert.match(home.headers['content-type'], /^text\/html\b/i);
  assert.match(home.headers['x-robots-tag'] || '', /noindex/i);
  assert.ok(home.headers['content-security-policy']);
  assert.equal(home.headers['x-content-type-options'], 'nosniff');
  assert.match(home.headers['referrer-policy'] || '', /no-referrer|strict-origin/i);
  const head = await request(port, '/', 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
  assert.equal(head.headers['content-type'], home.headers['content-type']);
  const style = await request(port, '/styles.css');
  assert.equal(style.status, 200);
  assert.match(style.headers['content-type'], /^text\/css\b/i);
  assert.ok(style.body.length > 200);
  const robots = await request(port, '/robots.txt');
  assert.equal(robots.status, 200);
  assert.match(robots.body, /^Disallow:\s*\/\s*$/mi);
  const health = await request(port, '/healthz');
  assert.equal(health.status, 200);
  assert.deepEqual(JSON.parse(health.body), {status:'ok'});
  assert.match(health.headers['x-robots-tag'] || '', /noindex/i);
  for (const unknown of ['/not-found', '/sitemap.xml', '/package.json', '/.env']) {
    const result = await request(port, unknown);
    assert.equal(result.status, 404, unknown);
    assert.doesNotMatch(result.body, /PRIVATE_FIXTURE|<title>/i);
  }
  const rejectedMethod = await request(port, '/', 'POST');
  assert.equal(rejectedMethod.status, 405);
  assert.match(rejectedMethod.headers.allow || '', /GET/);
  assert.match(rejectedMethod.headers.allow || '', /HEAD/);
  for (const invalid of ['/../package.json', '/%2e%2e/package.json', '/?private=1', '//example.test/']) {
    assert.equal((await request(port, invalid)).status, 400, invalid);
  }
});

async function writeConfig(dir, overrides) {
  const config = JSON.parse(await fs.readFile(path.join(root, 'site.config.json'), 'utf8'));
  await fs.writeFile(path.join(dir, 'site.config.json'), JSON.stringify({...config, ...overrides}));
}

test('publication is explicit: validated HTTPS origin, escaped content, then clean rollback', async (t) => {
  const dir = await fixture(t);
  // Reserved fixture origin is intentionally not eligible for publishing.
  // This syntactically valid domain is used only in generated strings; no network is contacted.
  const origin = 'https://voss-launch-kit-fixture.dev';
  await writeConfig(dir, {indexable: true, siteUrl: origin,
    name: '<script>fixture</script> & "name"', description: '<img src=x onerror=alert(1)> & "description"'});
  build(dir);
  const page = await readBuilt(dir, 'index.html');
  const robots = await readBuilt(dir, 'robots.txt');
  const sitemap = await readBuilt(dir, 'sitemap.xml');
  assert.match(page, /<link rel="canonical" href="https:\/\/voss-launch-kit-fixture\.dev\/">/);
  assert.match(page, /<meta name="robots" content="index, follow">/);
  assert.match(page, /&lt;script&gt;fixture&lt;\/script&gt; &amp; &quot;name&quot;/);
  assert.match(page, /&lt;img src=x onerror=alert\(1\)&gt; &amp; &quot;description&quot;/);
  assert.doesNotMatch(page, /<script\b|<img\b/i);
  assert.match(robots, /^Allow:\s*\/\s*$/mi);
  assert.ok(robots.includes('Sitemap: ' + origin + '/sitemap.xml'));
  assert.ok(sitemap.includes('<loc>' + origin + '/</loc>'));

  const port = await preview(t, dir);
  assert.match((await request(port, '/')).headers['x-robots-tag'], /noindex/i);
  assert.equal((await request(port, '/sitemap.xml')).status, 200);

  await writeConfig(dir, {indexable: false});
  build(dir);
  assert.ok(!(await builtFiles(dir)).includes('sitemap.xml'));
  assert.match(await readBuilt(dir, 'index.html'), /noindex/);
  assert.equal((await request(port, '/sitemap.xml')).status, 404);
});

test('invalid configuration fails before publishing and does not overwrite previous output', async (t) => {
  const dir = await fixture(t);
  build(dir);
  const original = await readBuilt(dir, 'index.html');
  for (const overrides of [
    { indexable: true, siteUrl: 'https://example.test' },
    { indexable: true, siteUrl: 'http://voss-launch-kit-fixture.dev' },
    { indexable: true, siteUrl: 'https://user:password@voss-launch-kit-fixture.dev/' },
    { indexable: true, siteUrl: 'https://voss-launch-kit-fixture.dev/?private=value' },
    { indexable: 'true' },
    { outputDir: '..' },
  ]) {
    await writeConfig(dir, overrides);
    const result = execute(dir, ['scripts/build.mjs']);
    assert.notEqual(result.status, 0);
    assert.doesNotMatch(result.stdout + result.stderr, /user:password|private=value/);
    assert.equal(await readBuilt(dir, 'index.html'), original);
    assert.ok(!(await builtFiles(dir)).includes('sitemap.xml'));
  }
});

test('build refuses an unexpected existing file and preserves the full directory', async (t) => {
  const dir = await fixture(t);
  build(dir);
  const sentinel = path.join(dir, 'dist', 'sentinel.txt');
  await fs.writeFile(sentinel, 'fixture only');
  const before = await readBuilt(dir, 'index.html');
  await writeConfig(dir, {name: 'Changed fixture'});
  const result = execute(dir, ['scripts/build.mjs']);
  assert.notEqual(result.status, 0);
  assert.equal(await fs.readFile(sentinel, 'utf8'), 'fixture only');
  assert.equal(await readBuilt(dir, 'index.html'), before);
});

test('an allowlisted preview name cannot expose an outside hard-linked fixture file', async (t) => {
  const dir = await fixture(t);
  build(dir);
  const outside = path.join(dir, 'sentinel.txt');
  await fs.writeFile(outside, 'PRIVATE_FIXTURE');
  const port = await preview(t, dir);
  const file = path.join(dir, 'dist', 'styles.css');
  await fs.rm(file);
  try {
    await fs.link(outside, file);
  } catch (error) {
    if (['EPERM','ENOTSUP','EXDEV','EACCES'].includes(error.code)) {
      t.skip('Filesystem does not allow a hard-link fixture.');
      return;
    }
    throw error;
  }
  const res = await request(port, '/styles.css');
  assert.equal(res.status, 404);
  assert.doesNotMatch(res.body, /PRIVATE_FIXTURE/);
  assert.notEqual(execute(dir, ['scripts/build.mjs']).status, 0);
  assert.equal(await fs.readFile(outside, 'utf8'), 'PRIVATE_FIXTURE');
});
