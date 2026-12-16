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

// A missing path is an ordinary 404; anything else is logged, then also 404.
/** @param {unknown} error */
function notServable(error) {
  const code = /** @type {{ code?: string }} */ (error).code;
  if (code !== 'ENOENT' && code !== 'ENOTDIR')
    console.error('Static file check failed:', error);
  return undefined;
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
  if (!file.startsWith(root + path.sep)) return undefined;
  try {
    if (!fs.lstatSync(file).isFile()) return undefined;
    const real = path.join(fs.realpathSync(root), path.relative(root, file));
    return fs.realpathSync(file) === real ? file : undefined;
  } catch (error) {
    return notServable(error);
  }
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
    .on('error', (error) => {
      console.error('Could not send ' + file + ':', error);
      res.destroy();
    })
    .pipe(res);
}

/**
 * Normalized request pathname, still percent-encoded, or undefined for a
 * malformed URL.
 * @param {string | undefined} url
 */
export function requestPath(url) {
  try {
    const { pathname } = new URL(url ?? '/', 'http://host');
    decodeURIComponent(pathname); // throws on malformed percent-encoding
    return path.posix.normalize(pathname);
  } catch {
    return undefined; // answered with 400 Bad Request
  }
}

/**
 * Sets the security and cache headers and keeps Cache-Control fixed: the
 * adapter marks /_astro/ files immutable, where Nginx sent no-cache.
 * @param {import('node:http').ServerResponse} res
 * @param {string} pathname
 */
function setHostingHeaders(res, pathname) {
  for (const [key, value] of Object.entries(securityHeaders))
    res.setHeader(key, value);
  res.setHeader('Cache-Control', cacheControl(pathname));
  const setHeader = res.setHeader;
  res.setHeader = (name, value) =>
    name.toLowerCase() === 'cache-control'
      ? res
      : setHeader.call(res, name, value);
}

/**
 * The Nginx location rules: /healthz, the internal /404.html, 404 for any
 * path ending in / except /, and only existing regular files otherwise.
 * @param {string} client
 * @param {string} pathname
 * @returns {{ status: number, file?: string, serve?: boolean }}
 */
export function route(client, pathname) {
  if (pathname === '/healthz') {
    const index = servedFile(client, '/');
    return { status: index ? 200 : 503, file: index };
  }
  const missing = { status: 404, file: servedFile(client, '/404.html') };
  if (pathname === '/404.html') return missing;
  if (pathname !== '/' && pathname.endsWith('/')) return missing;
  return servedFile(client, pathname) ? { status: 200, serve: true } : missing;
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
    const pathname = requestPath(req.url);
    setHostingHeaders(res, pathname ?? '/');
    if (pathname === undefined) {
      res.statusCode = 400;
      return res.end();
    }
    const result = route(client, pathname);
    if (!result.serve) return sendHtml(req, res, result.status, result.file);
    req.url = pathname;
    return listener(req, res);
  };
}
