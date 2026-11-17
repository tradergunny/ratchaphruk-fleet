// PROTOTYPE. One-off jobs against the LINE account. Reads .env.local like `npm run dev`.
//   npm run richmenu         install the rich menu (picture + buttons) as everyone's default
//   npm run richmenu:image   redraw richmenu/richmenu.png from richmenu/template.html (needs Google Chrome)
//   npm run line:check       ask LINE to validate every message this demo sends, without sending any
//   npm run line:samples     write every message as JSON to samples/, to paste into LINE's Flex Message Simulator
import { readFile, writeFile, mkdir, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as M from './lib/messages.js';
import { installRichMenu } from './lib/richmenu.js';

const here = dirname(fileURLToPath(import.meta.url));
const env = process.env;

function samples() {
  // Sample values only, for checking layout. The real ones come from WORKSHOP_* when set.
  const ws = M.workshopFrom({ WORKSHOP_NAME: 'อู่สหกรณ์ราชพฤกษ์', WORKSHOP_ADDRESS: 'ที่อยู่ตัวอย่าง', WORKSHOP_LAT: '13.7563', WORKSHOP_LNG: '100.5018', WORKSHOP_PHONE: '020000000', WORKSHOP_HOURS: 'จ.–ส. 08:00–17:00', ...Object.fromEntries(Object.entries(env).filter(([k, v]) => k.startsWith('WORKSHOP_') && v)) });
  const inv = { id: 'A-312', plate: 'ทล 4456', name: 'วันชัย', work: 'ถ่ายน้ำมันเครื่องพร้อมกรอง', date: '2026-11-09', half: 'pm', coopPays: true, coopName: 'สหกรณ์ราชพฤกษ์', days: [] };
  return {
    welcome: M.welcome('วันชัย', ws, false),
    invitation: M.invitation(inv),
    ticket: M.ticket(inv, ws),
    location: M.location(ws),
    contact: M.contact(ws),
    mine: M.carousel('นัดของคุณ 2 รายการ', [M.ticket(inv, ws), M.invitation({ ...inv, id: 'A-400', date: '2026-11-12', half: 'am' })]),
    help: M.text('ช่องนี้ใช้แจ้งนัดอัตโนมัติ ยังไม่มีเจ้าหน้าที่อ่านข้อความค่ะ', M.menuQuickReply()),
  };
}

const jobs = {
  async richmenu() {
    const file = join(here, 'richmenu', 'richmenu.jpg');
    if ((await stat(file)).size > 1024 * 1024) throw new Error('richmenu.jpg is over LINE\'s 1 MB limit');
    const r = await installRichMenu(env, await readFile(file), 'image/jpeg');
    console.log(`Rich menu installed (${r.richMenuId}), replaced ${r.replaced} older one(s). Close and reopen the chat to see it.`);
  },
  async 'richmenu:image'() {
    const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    // Chrome draws a PNG; a JPEG keeps a photo under LINE's 1 MB limit.
    const png = join(tmpdir(), `richmenu-${process.pid}.png`), out = join(here, 'richmenu', 'richmenu.jpg');
    execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=2500,1686',
      '--allow-file-access-from-files', '--virtual-time-budget=5000', `--screenshot=${png}`, `file://${join(here, 'richmenu', 'template.html')}`], { stdio: 'ignore' });
    for (const q of [88, 80, 70]) {
      execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', String(q), png, '--out', out], { stdio: 'ignore' });
      if ((await stat(out)).size <= 1000 * 1024) break;
    }
    await rm(png, { force: true });
    console.log(`Wrote ${out} (${Math.round((await stat(out)).size / 1024)} KB)`);
  },
  async check() {
    const token = (env.LINE_CHANNEL_ACCESS_TOKEN || '').trim().replace(/^["']|["']$/g, '');
    if (!token) throw new Error('LINE_CHANNEL_ACCESS_TOKEN is not set');
    let bad = 0;
    for (const [name, m] of Object.entries(samples())) {
      if (!m) { console.log(`skip ${name} (no map pin set)`); continue; }
      const r = await fetch(`${env.LINE_API_BASE || 'https://api.line.me'}/v2/bot/message/validate/reply`, {
        method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ messages: [m] }) });
      console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${name}${r.ok ? '' : ' ' + (await r.text()).slice(0, 300)}`);
      if (!r.ok) bad += 1;
    }
    if (bad) process.exitCode = 1;
  },
  async samples() {
    const dir = join(here, 'samples');
    await mkdir(dir, { recursive: true });
    for (const [name, m] of Object.entries(samples())) if (m) await writeFile(join(dir, `${name}.json`), JSON.stringify(m.contents || m, null, 2));
    console.log(`Wrote ${dir}. Paste a file into https://developers.line.biz/flex-simulator/ to see it.`);
  },
};

const job = jobs[process.argv[2]];
if (!job) { console.log(`Usage: node line-tools.mjs ${Object.keys(jobs).join(' | ')}`); process.exit(1); }
job().catch((e) => { console.error(e.message); process.exit(1); });
