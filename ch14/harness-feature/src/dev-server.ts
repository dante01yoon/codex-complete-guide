import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { demoReservations } from './booking/demo-reservations.ts';
import { renderMyBookings } from './ui/my-bookings.ts';

const styles = readFileSync(new URL('./ui/my-bookings.css', import.meta.url), 'utf8');
const script = ts.transpileModule(readFileSync(new URL('./ui/my-bookings.client.ts', import.meta.url), 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const assets = new Map([
  ['/my-bookings.css', { content: styles, type: 'text/css' }],
  ['/my-bookings.js', { content: script, type: 'text/javascript' }],
]);

export function startDevServer(port = 0) {
  const sessions = new Map<string, Set<string>>();
  const server = createServer((request, response) => {
    const { method, url, headers } = request;
    const asset = method === 'GET' && url ? assets.get(url) : undefined;
    if (asset) {
      response.writeHead(200, { 'Content-Type': `${asset.type}; charset=utf-8`, 'Cache-Control': 'no-store' });
      response.end(asset.content);
      return;
    }

    const sessionId = headers.cookie?.match(/(?:^|;\s*)ev_demo=([^;]+)/)?.[1];
    let cancelled = sessionId ? sessions.get(sessionId) : undefined;
    if (method === 'GET' && url === '/') {
      if (!cancelled) {
        const id = randomUUID();
        cancelled = new Set();
        sessions.set(id, cancelled);
        response.setHeader('Set-Cookie', `ev_demo=${id}; Path=/; HttpOnly; SameSite=Strict`);
      }
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(renderMyBookings(cancelled));
      return;
    }

    const cancellation = method === 'POST' && url?.match(/^\/reservations\/([a-z-]+)\/cancel$/);
    if (cancellation) {
      const [, id] = cancellation;
      if (!cancelled || (headers.origin && headers.origin !== `http://${headers.host}`)) {
        response.writeHead(403).end();
      } else if (demoReservations.some((booking) => booking.id === id)) {
        cancelled.add(id);
        response.writeHead(303, { Location: `/#booking-${id}` }).end();
      } else {
        response.writeHead(404).end();
      }
      return;
    }
    response.writeHead(404).end();
  });
  return server.listen(port, '127.0.0.1');
}

export function devServerUrl(server: ReturnType<typeof startDevServer>) {
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('개발 서버가 시작되지 않았습니다.');
  return `http://127.0.0.1:${address.port}/`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = startDevServer(4173);
  server.once('listening', () => console.log(devServerUrl(server)));
}
