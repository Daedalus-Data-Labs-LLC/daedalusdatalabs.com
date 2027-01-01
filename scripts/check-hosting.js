// No network access during builds. Pass an HTTPS origin to test a deployed copy.
const assert = require('node:assert/strict');
const { readFileSync, readdirSync, statSync } = require('node:fs');
const { join } = require('node:path');
const config = require('../vercel.json');

const root = join(__dirname, '..');
const pages = ['/', '/sterling/support/', '/sterling/privacy/'];
const primary = 'https://daedalusdatalabs.com';
const www = 'www.daedalusdatalabs.com';
const oneDay = 'public, max-age=86400';
const cache = new Set();

// Use Vercel's rules as the asset list. HTML must always revalidate.
for (const { source, headers } of config.headers) {
  const controls = headers.filter(header => header.key.toLowerCase() === 'cache-control');
  if (!controls.length) continue;
  assert.match(source, /^\/assets\/(?:[\w-]+\/)*[\w-]+\.[\w-]+$/);
  assert.ok(statSync(join(root, source)).isFile(), source);
  assert.ok(!cache.has(source), 'Duplicate cache rule for ' + source);
  assert.equal(controls.length, 1, source);
  assert.equal(controls[0].value, oneDay, source);
  cache.add(source);
}
assert.equal(cache.size, 10, 'Review the one-day asset list if the cache policy changes');
assert.deepEqual(config.redirects, [
  { source: '/:path(.*)', has: [{ type: 'host', value: www }], destination: primary + '/:path', statusCode: 301 },
  ...pages.slice(1).map(path => ({ source: path.slice(0, -1), destination: path, statusCode: 301 }))
]);
console.log('Verified ' + cache.size + ' cache rules and the www and Sterling redirects.');

async function request(url, status) {
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
  assert.equal(res.status, status, url + ' returned HTTP ' + res.status);
  if ([new URL(primary).hostname, www].includes(new URL(url).hostname)) {
    assert.ok(res.headers.has('x-vercel-id'), url + ' has no Vercel response ID');
  }
  return res;
}

async function redirect(from, to) {
  const res = await request(from, 301);
  await res.body?.cancel();
  assert.equal(new URL(res.headers.get('location'), from).href, to, from);
}

async function checkFile(origin, path) {
  const file = path.endsWith('/') ? path + 'index.html' : path;
  const res = await request(origin + path, 200);
  const expected = readFileSync(join(root, file));
  const actual = Buffer.from(await res.arrayBuffer());
  assert.ok(expected.equals(actual), path + ' differs from the checkout');
  const control = res.headers.get('cache-control') || '';
  const expectedControl = cache.has(path) ? oneDay : 'public, max-age=0, must-revalidate';
  assert.equal(control.replaceAll(' ', ''), expectedControl.replaceAll(' ', ''), path + ' cache');
  if (file.endsWith('.html')) assert.match(res.headers.get('content-type'), /^text\/html\b/i, path);
}

async function checkDeployment(origin) {
  assert.ok(origin.startsWith('https://') && new URL(origin).origin === origin,
    'Pass an HTTPS origin without a trailing slash');
  const files = ['/favicon.ico', '/favicon.svg', ...pages, ...pages.map(path => path + 'index.html')];
  for (const name of readdirSync(join(root, 'assets'), { recursive: true })) {
    if (statSync(join(root, 'assets', name)).isFile()) files.push('/assets/' + name.replaceAll('\\', '/'));
  }
  for (let i = 0; i < files.length; i += 4) {
    await Promise.all(files.slice(i, i + 4).map(path => checkFile(origin, path)));
  }
  for (const path of pages.slice(1)) {
    await redirect(origin + path.slice(0, -1) + '?ref=test', origin + path + '?ref=test');
  }
  if (origin === primary) {
    for (const path of pages) await redirect('https://' + www + path + '?ref=test', primary + path + '?ref=test');
  }
  const missing = await request(origin + '/sterling/missing-check/', 404);
  await missing.body?.cancel();
  console.log(origin + ' passed ' + files.length + ' content and cache checks, redirects and a missing page.');
}

if (process.argv[2]) {
  checkDeployment(process.argv[2]).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
