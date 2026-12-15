import fs from 'node:fs';
import path from 'node:path';

// Response rules carried over from the retired Nginx configuration.
export const securityHeaders = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy':
    "default-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Strict-Transport-Security': 'max-age=31536000',
  'Permissions-Policy':
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
});

/** @param {string} pathname */
export const cacheControl = (pathname) =>
  /^\/(?:assets|fonts)\//.test(pathname)
    ? 'public, max-age=2592000'
    : 'no-cache';

/** @param {string} file */
function regularFile(file) {
  try {
    return fs.lstatSync(file).isFile();
  } catch {
    return false;
  }
}

/**
 * Returns the served file for a decoded pathname, or undefined. Only regular
 * files inside the webroot, reached without any symlink, are served.
 * @param {string} client
 * @param {string} pathname
 */
export function servedFile(client, pathname) {
  const root = path.resolve(client);
  const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
  if (!file.startsWith(root + path.sep) || !regularFile(file)) return undefined;
  try {
    const realRoot = fs.realpathSync(root);
    if (
      fs.realpathSync(file) !== path.join(realRoot, path.relative(root, file))
    )
      return undefined;
  } catch {
    return undefined;
  }
  return file;
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {string | undefined} file
 */
function sendHtml(req, res, status, file) {
  res.statusCode = status;
  if (!file) return res.end();
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file)
    .on('error', () => res.destroy())
    .pipe(res);
}

/**
 * Wraps the standalone adapter's request listener. Every response gets the
 * security and cache headers; only existing regular files reach the adapter.
 * @param {string} client Built webroot (dist/client).
 * @param {import('node:http').RequestListener} listener
 * @returns {import('node:http').RequestListener}
 */
export function withHostingRules(client, listener) {
  return (req, res) => {
    let pathname;
    try {
      pathname = path.posix.normalize(
        decodeURIComponent(new URL(req.url ?? '/', 'http://host').pathname),
      );
    } catch {
      pathname = undefined;
    }
    for (const [key, value] of Object.entries(securityHeaders))
      res.setHeader(key, value);
    res.setHeader('Cache-Control', cacheControl(pathname ?? '/'));
    // The adapter marks /_astro/ files immutable; Nginx sent no-cache there.
    const setHeader = res.setHeader;
    res.setHeader = (name, value) =>
      name.toLowerCase() === 'cache-control'
        ? res
        : setHeader.call(res, name, value);
    if (pathname === undefined) {
      res.statusCode = 400;
      return res.end();
    }
    const notFound = () =>
      sendHtml(req, res, 404, servedFile(client, '/404.html'));
    if (pathname === '/healthz') {
      const index = servedFile(client, '/');
      return sendHtml(req, res, index ? 200 : 503, index);
    }
    if (pathname === '/404.html') return notFound();
    if (pathname !== '/' && pathname.endsWith('/')) return notFound();
    if (!servedFile(client, pathname)) return notFound();
    req.url = encodeURI(pathname);
    return listener(req, res);
  };
}
