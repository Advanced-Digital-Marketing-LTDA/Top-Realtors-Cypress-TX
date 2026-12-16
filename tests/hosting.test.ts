import { afterEach, expect, test } from 'vitest';
import { createServer, type Server } from 'node:http';
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cacheControl, withHostingRules } from '../scripts/lib/hosting.mjs';

// The exact values the retired deploy/nginx.conf sent on every response.
const nginxHeaders = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'content-security-policy':
    "default-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'strict-transport-security': 'max-age=31536000',
  'permissions-policy':
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'x-frame-options': 'DENY',
  'cross-origin-opener-policy': 'same-origin',
};
const cleanup: (() => void)[] = [];
afterEach(() => cleanup.splice(0).forEach((done) => done()));

async function serve(files: boolean) {
  const dir = mkdtempSync(join(tmpdir(), 'cypress-hosting-'));
  const client = join(dir, 'client');
  mkdirSync(client);
  if (files) {
    writeFileSync(join(client, 'index.html'), 'home page');
    writeFileSync(join(client, '404.html'), 'missing page');
    writeFileSync(join(client, 'about.html'), 'about page');
    writeFileSync(join(client, 'build.json'), '{}');
    mkdirSync(join(client, 'assets'));
    writeFileSync(join(client, 'assets/photo.jpg'), 'photo');
    mkdirSync(join(client, 'fonts'));
    writeFileSync(join(client, 'fonts/face.woff2'), 'font');
    mkdirSync(join(client, '_astro'));
    writeFileSync(join(client, '_astro/site.css'), 'css');
    mkdirSync(join(client, 'realtors'));
    writeFileSync(join(dir, 'outside.html'), 'outside');
    symlinkSync(join(dir, 'outside.html'), join(client, 'linked.html'));
    mkdirSync(join(dir, 'outside-dir'));
    writeFileSync(join(dir, 'outside-dir/page.html'), 'outside');
    symlinkSync(join(dir, 'outside-dir'), join(client, 'linked-dir'), 'dir');
  }
  const delegated: string[] = [];
  const server: Server = createServer(
    withHostingRules(client, (req, res) => {
      delegated.push(req.url ?? '');
      // The adapter marks /_astro/ immutable; the hosting rules must keep no-cache.
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.end('served');
    }),
  );
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  cleanup.push(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No port');
  const get = async (route: string, method = 'GET') => {
    const response = await fetch('http://127.0.0.1:' + address.port + route, {
      method,
      redirect: 'manual',
    });
    return { response, body: await response.text() };
  };
  return { get, delegated };
}

test('cache policy matches the Nginx locations', () => {
  expect(cacheControl('/assets/photo.jpg')).toBe('public, max-age=2592000');
  expect(cacheControl('/fonts/face.woff2')).toBe('public, max-age=2592000');
  expect(cacheControl('/')).toBe('no-cache');
  expect(cacheControl('/assets')).toBe('no-cache');
  expect(cacheControl('/_astro/site.css')).toBe('no-cache');
  expect(cacheControl('/realtors/assets/x.jpg')).toBe('no-cache');
});

test('existing files reach the adapter with every header and cache rule', async () => {
  const { get, delegated } = await serve(true);
  for (const [route, cache] of [
    ['/', 'no-cache'],
    ['/about.html', 'no-cache'],
    ['/build.json', 'no-cache'],
    ['/_astro/site.css', 'no-cache'],
    ['/assets/photo.jpg', 'public, max-age=2592000'],
    ['/fonts/face.woff2', 'public, max-age=2592000'],
  ]) {
    const { response, body } = await get(route);
    expect(response.status, route).toBe(200);
    expect(body).toBe('served');
    expect(delegated.at(-1)).toBe(route);
    expect(response.headers.get('cache-control'), route).toBe(cache);
    for (const [key, value] of Object.entries(nginxHeaders))
      expect(response.headers.get(key), route + ' ' + key).toBe(value);
    expect(response.headers.get('server')).toBeNull();
  }
  expect(delegated).toHaveLength(6);
});

test('unknown, aliased, directory, trailing-slash and symlinked paths are genuine 404s', async () => {
  const { get, delegated } = await serve(true);
  for (const route of [
    '/nope',
    '/about',
    '/about.html/',
    '/about.html/child',
    '/_image',
    '/404.html',
    '/realtors',
    '/realtors/',
    '/assets/',
    '/linked.html',
    '/linked-dir/page.html',
    '/%2e%2e/outside.html',
    '/.env',
  ]) {
    const { response, body } = await get(route);
    expect(response.status, route).toBe(404);
    expect(body, route).toBe('missing page');
    expect(response.headers.get('content-type')).toBe(
      'text/html; charset=utf-8',
    );
    for (const [key, value] of Object.entries(nginxHeaders))
      expect(response.headers.get(key), route + ' ' + key).toBe(value);
  }
  expect((await get('/assets/')).response.headers.get('cache-control')).toBe(
    'public, max-age=2592000',
  );
  expect((await get('/nope', 'HEAD')).body).toBe('');
  expect(delegated).toEqual([]);
});

test('healthz serves the built index, and 503 when the webroot is empty', async () => {
  const ready = await serve(true);
  const healthy = await ready.get('/healthz');
  expect(healthy.response.status).toBe(200);
  expect(healthy.body).toBe('home page');
  expect(healthy.response.headers.get('cache-control')).toBe('no-cache');
  const empty = await serve(false);
  const unhealthy = await empty.get('/healthz');
  expect(unhealthy.response.status).toBe(503);
  expect(unhealthy.response.headers.get('x-frame-options')).toBe('DENY');
  const missing = await empty.get('/');
  expect(missing.response.status).toBe(404);
  expect(empty.delegated).toEqual([]);
});

test('malformed percent-encoding is rejected before the adapter', async () => {
  const { get, delegated } = await serve(true);
  const { response } = await get('/bad%zz');
  expect(response.status).toBe(400);
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(delegated).toEqual([]);
});

test('an encoded slash is not decoded into another page', async () => {
  const { get, delegated } = await serve(true);
  const { response, body } = await get('/%2Fabout.html');
  expect(response.status).toBe(404);
  expect(body).toBe('missing page');
  expect(delegated).toEqual([]);
});
