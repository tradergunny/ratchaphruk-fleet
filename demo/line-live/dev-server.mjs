// PROTOTYPE. Local stand-in for the host: serves public/ and the four API routes. npm run dev
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleInvite, handleState, handleReset, handleWebhook } from './lib/core.js';

const here = dirname(fileURLToPath(import.meta.url));
process.env.DEMO_STATE_FILE ||= join(here, '.state.json');
const routes = { '/api/invite': handleInvite, '/api/state': handleState, '/api/reset': handleReset, '/api/webhook': handleWebhook };
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json' };
const port = Number(process.env.PORT) || 8790;
// DEMO_FAKE_LINE=1 stands in for LINE itself, so the page can be tried with no account: calls land in `sent`.
const fake = process.env.DEMO_FAKE_LINE === '1', sent = [];
if (fake) {
  Object.assign(process.env, { LINE_API_BASE: `http://localhost:${port}/__line`, LINE_CHANNEL_SECRET: 'local', LINE_CHANNEL_ACCESS_TOKEN: 'local' });
  // Made-up workshop details so the map and call buttons appear. Never used when talking to the real LINE.
  for (const [k, v] of Object.entries({ WORKSHOP_NAME: 'อู่ตัวอย่าง', WORKSHOP_ADDRESS: 'ที่อยู่ตัวอย่าง กรุงเทพฯ', WORKSHOP_LAT: '13.7563', WORKSHOP_LNG: '100.5018', WORKSHOP_PHONE: '020000000', WORKSHOP_HOURS: 'จ.–ส. 08:00–17:00' })) process.env[k] ||= v;
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  try {
    if (fake && url.pathname.startsWith('/__line/')) {
      const chunks = []; for await (const c of req) chunks.push(c);
      if (url.pathname === '/__line/sent') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(sent)); return; }
      sent.push({ path: url.pathname.slice(7), body: chunks.length ? JSON.parse(Buffer.concat(chunks)) : null });
      res.writeHead(200, { 'content-type': 'application/json' }).end(url.pathname.includes('/profile/') ? '{"displayName":"โทรศัพท์ทดลอง"}' : '{}'); return;
    }
    const handler = routes[url.pathname];
    if (handler) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      const r = await handler(new Request(url, { method: req.method, headers: req.headers, body: body.length ? body : undefined }));
      res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
    }
    const file = normalize(join(here, 'public', url.pathname === '/' ? 'index.html' : url.pathname));
    if (!file.startsWith(join(here, 'public'))) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': types[file.slice(file.lastIndexOf('.'))] || 'application/octet-stream', 'cache-control': 'no-store' }).end(data);
  } catch (e) {
    if (e.code === 'ENOENT') res.writeHead(404).end('not found'); else { console.error(e); res.writeHead(500).end('error'); }
  }
}).listen(port, () => console.log(`live demo on http://localhost:${port}`));
