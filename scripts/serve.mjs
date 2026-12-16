import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { withHostingRules } from './lib/hosting.mjs';

// The standalone adapter serves public files before any Astro middleware runs,
// so the hosting rules wrap its request listener instead.
const client = fileURLToPath(new URL('../dist/client/', import.meta.url));
const servers = [];
// Access log on stdout in Nginx's combined format; /healthz is not logged.
const withAccessLog = (listener) => (req, res) => {
  const url = req.url;
  if (url !== '/healthz')
    res.once('finish', () =>
      process.stdout.write(
        `${req.socket.remoteAddress ?? '-'} - - [${new Date().toISOString()}] "${req.method} ${url} HTTP/${req.httpVersion}" ${res.statusCode} ${res.getHeader('content-length') ?? '-'} "${req.headers.referer ?? '-'}" "${req.headers['user-agent'] ?? '-'}"\n`,
      ),
    );
  return listener(req, res);
};
const createServer = http.createServer;
http.createServer = (...args) => {
  const server = createServer.apply(
    http,
    args.map((arg) =>
      typeof arg === 'function'
        ? withAccessLog(withHostingRules(client, arg))
        : arg,
    ),
  );
  servers.push(server);
  return server;
};

// Docker stops with SIGTERM: stop accepting connections, then exit.
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, () => {
    for (const server of servers) server.close();
    setTimeout(() => process.exit(0), 10000).unref();
  });

await import('../dist/server/entry.mjs');
