// The whole live path against a stand-in for LINE: link a phone, invite, accept, pick another day.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { handleInvite, handleState, handleReset, handleWebhook } from '../lib/core.js';
import { richMenu, installRichMenu } from '../lib/richmenu.js';

const calls = [];
let stub, env;
before(async () => {
  stub = createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks), json = req.headers['content-type'] === 'application/json';
    calls.push({ method: req.method, path: req.url, auth: req.headers.authorization, body: !raw.length ? null : json ? JSON.parse(raw) : raw });
    res.setHeader('content-type', 'application/json');
    const canned = { '/v2/bot/richmenu': { richMenuId: 'rm-new' }, '/v2/bot/richmenu/list': { richmenus: [{ name: 'fleet-demo-menu', richMenuId: 'rm-old' }, { name: 'someone-else', richMenuId: 'rm-keep' }] } };
    res.end(req.url.startsWith('/v2/bot/profile/') ? JSON.stringify({ displayName: 'สมชาย' }) : JSON.stringify(canned[req.url] || {}));
  });
  await new Promise((r) => stub.listen(0, r));
  env = { LINE_CHANNEL_SECRET: 'secret', LINE_CHANNEL_ACCESS_TOKEN: 'token', DEMO_KEY: 'key', LINE_API_BASE: `http://localhost:${stub.address().port}`,
    WORKSHOP_NAME: 'อู่สหกรณ์ราชพฤกษ์', WORKSHOP_ADDRESS: 'ถนนตัวอย่าง', WORKSHOP_LAT: '13.75', WORKSHOP_LNG: '100.5', WORKSHOP_PHONE: '02-000-0000', WORKSHOP_HOURS: 'จ.–ส. 08:00–17:00' };
});
after(() => stub.close());

const key = { 'x-demo-key': 'key' };
const hook = (events, secret = 'secret') => {
  const raw = JSON.stringify({ events });
  return handleWebhook(new Request('http://x/api/webhook', { method: 'POST', body: raw, headers: { 'x-line-signature': createHmac('sha256', secret).update(raw).digest('base64') } }), env);
};
const state = async (since = 0) => (await handleState(new Request(`http://x/api/state?since=${since}`, { headers: key }), env)).json();
const invite = (extra = {}) => handleInvite(new Request('http://x/api/invite', { method: 'POST', headers: key, body: JSON.stringify({
  id: 'A-312', plate: 'ทล 4456', name: 'วันชัย', work: 'ถ่ายน้ำมันเครื่องพร้อมกรอง', date: '2026-11-09', half: 'pm', coopPays: true, coopName: 'สหกรณ์ราชพฤกษ์',
  days: ['2026-11-10', '2026-11-11'], ...extra }) }), env);
const user = { type: 'user', userId: 'U1' };
const lastReply = () => calls.filter((c) => c.path === '/v2/bot/message/reply').at(-1).body;

test('a webhook with a wrong signature is refused', async () => {
  assert.equal((await hook([{ type: 'follow', source: user, replyToken: 'r' }], 'wrong')).status, 401);
});

test('the console Verify call, with no events, succeeds', async () => {
  assert.equal((await hook([])).status, 200);
});

test('the calendar cannot read state or send without the demo key', async () => {
  assert.equal((await handleState(new Request('http://x/api/state'), env)).status, 401);
  assert.equal((await handleInvite(new Request('http://x/api/invite', { method: 'POST', body: '{}' }), env)).status, 401);
});

test('an invitation with nobody linked is refused', async () => {
  await handleReset(new Request('http://x/api/reset?all=1', { method: 'POST', headers: key }), env);
  assert.equal((await invite()).status, 409);
});

test('adding the account links the phone, without exposing its LINE id', async () => {
  assert.equal((await hook([{ type: 'follow', source: user, replyToken: 'r0' }])).status, 200);
  const s = await state();
  assert.equal(s.contacts.length, 1);
  assert.equal(s.contacts[0].name, 'สมชาย');
  assert.ok(!JSON.stringify(s).includes('U1'));
});

test('an invitation is pushed to the linked phone with both buttons', async () => {
  const r = await invite();
  assert.equal(r.status, 200);
  const push = calls.filter((c) => c.path === '/v2/bot/message/push').at(-1);
  assert.equal(push.auth, 'Bearer token');
  assert.equal(push.body.to, 'U1');
  const flat = JSON.stringify(push.body.messages[0]);
  assert.match(flat, /วันจันทร์ที่ 9 พ\.ย\. ช่วงบ่าย/);
  assert.match(flat, /สหกรณ์ราชพฤกษ์รับผิดชอบ/);
  assert.deepEqual(push.body.messages[0].contents.footer.contents.map((b) => b.action.data), ['a=ok&id=A-312', 'a=pick&id=A-312']);
});

test('tapping "สะดวก" records the answer and replies', async () => {
  const before = (await state()).seq;
  await hook([{ type: 'postback', source: user, replyToken: 'r1', postback: { data: 'a=ok&id=A-312' } }]);
  const s = await state(before);
  assert.deepEqual(s.events.map((e) => [e.id, e.type, e.date, e.half]), [['A-312', 'ok', '2026-11-09', 'pm']]);
  const reply = lastReply().messages;
  assert.match(reply[0].text, /ยืนยันนัดแล้ว/);
  assert.match(JSON.stringify(reply[1]), /ใบนัดเข้าซ่อม/);
  assert.match(JSON.stringify(reply[1]), /tel:02-000-0000|tel:020000000/);
  assert.deepEqual([reply[2].type, reply[2].latitude, reply[2].longitude], ['location', 13.75, 100.5]);
});

test('tapping "สะดวก" again shows the card but records nothing new', async () => {
  const before = (await state()).seq;
  await hook([{ type: 'postback', source: user, replyToken: 'r1b', postback: { data: 'a=ok&id=A-312' } }]);
  assert.equal((await state(before)).events.length, 0);
  assert.match(lastReply().messages[0].text, /ยืนยันไว้แล้ว/);
});

test('picking another day offers the open half-days, then moves the Appointment', async () => {
  await hook([{ type: 'postback', source: user, replyToken: 'r2', postback: { data: 'a=pick&id=A-312' } }]);
  const items = lastReply().messages[0].quickReply.items;
  assert.equal(items.length, 4);
  const before = (await state()).seq;
  await hook([{ type: 'postback', source: user, replyToken: 'r3', postback: { data: items[3].action.data } }]);
  const s = await state(before);
  assert.deepEqual(s.events.map((e) => [e.type, e.date, e.half]), [['move', '2026-11-11', 'pm']]);
  assert.match(lastReply().messages[0].text, /เลื่อนนัดเป็นวันพุธที่ 11 พ\.ย\. ช่วงบ่าย/);
  assert.match(JSON.stringify(lastReply().messages[1]), /วันพุธที่ 11 พ\.ย\./);
});

test('a day the workshop did not offer is refused', async () => {
  const before = (await state()).seq;
  await hook([{ type: 'postback', source: user, replyToken: 'r4', postback: { data: 'a=move&id=A-312&d=2027-01-01&h=am' } }]);
  assert.equal((await state(before)).events.length, 0);
});

test('a button on an invitation the server no longer knows gets a polite reply', async () => {
  await hook([{ type: 'postback', source: user, replyToken: 'r5', postback: { data: 'a=ok&id=A-999' } }]);
  assert.match(lastReply().messages[0].text, /ไม่อยู่ในระบบ/);
});

test('adding the account greets the driver by name', async () => {
  await hook([{ type: 'follow', source: user, replyToken: 'r6' }]);
  const m = lastReply().messages[0];
  assert.equal(m.type, 'flex');
  assert.match(JSON.stringify(m), /สวัสดีค่ะ คุณสมชาย/);
  await hook([{ type: 'follow', source: user, replyToken: 'r7', follow: { isUnblocked: true } }]);
  assert.match(JSON.stringify(lastReply().messages[0]), /ยินดีต้อนรับกลับ/);
});

test('an invitation to a contact who is no longer linked is refused, not sent to someone else', async () => {
  const pushes = calls.filter((c) => c.path === '/v2/bot/message/push').length;
  assert.equal((await invite({ to: 'gone000000' })).status, 409);
  assert.equal(calls.filter((c) => c.path === '/v2/bot/message/push').length, pushes);
});

test('an invitation for a car with no holder name still reads naturally', async () => {
  await invite({ id: 'A-400', name: '', coopName: '' });
  const flat = JSON.stringify(calls.filter((c) => c.path === '/v2/bot/message/push').at(-1).body);
  assert.ok(!flat.includes('เรียนคุณ อู่'));
  assert.match(flat, /สวัสดีค่ะ/);
  assert.match(flat, /สหกรณ์รับผิดชอบ/);
});

test('the rich menu buttons: my appointments, map, contact', async () => {
  await hook([{ type: 'postback', source: user, replyToken: 'm1', postback: { data: 'a=mine' } }]);
  const mine = lastReply().messages[0];
  assert.equal(mine.contents.type, 'carousel');
  assert.match(JSON.stringify(mine), /ใบนัดเข้าซ่อม/); // A-312, confirmed
  assert.match(JSON.stringify(mine), /รอคำตอบ/); // A-400, still waiting
  await hook([{ type: 'postback', source: user, replyToken: 'm2', postback: { data: 'a=map' } }]);
  assert.equal(lastReply().messages[0].type, 'location');
  await hook([{ type: 'postback', source: user, replyToken: 'm3', postback: { data: 'a=contact' } }]);
  assert.match(JSON.stringify(lastReply().messages[0]), /จ\.–ส\. 08:00–17:00/);
});

test('someone else cannot answer a driver\'s invitation', async () => {
  const before = (await state()).seq;
  await hook([{ type: 'postback', source: { type: 'user', userId: 'U2' }, replyToken: 'o1', postback: { data: 'a=ok&id=A-400' } }]);
  assert.equal((await state(before)).events.length, 0);
  assert.match(lastReply().messages[0].text, /บัญชีอื่น/);
});

test('a typed message gets a short "nobody reads this" reply, not one every time', async () => {
  const replies = () => calls.filter((c) => c.path === '/v2/bot/message/reply').length;
  await hook([{ type: 'message', source: user, replyToken: 't1', message: { type: 'text', text: 'สวัสดี' } }]);
  assert.match(lastReply().messages[0].text, /โทร 020000000/);
  const n = replies();
  await hook([{ type: 'message', source: user, replyToken: 't2', message: { type: 'text', text: 'อยู่ไหม' } }]);
  assert.equal(replies(), n);
});

test('with no workshop details set, messages leave them out instead of breaking', async () => {
  const bare = { ...env, WORKSHOP_NAME: '', WORKSHOP_ADDRESS: '', WORKSHOP_LAT: '', WORKSHOP_LNG: '', WORKSHOP_PHONE: '', WORKSHOP_HOURS: '' };
  const raw = JSON.stringify({ events: [{ type: 'postback', source: user, replyToken: 'b1', postback: { data: 'a=map' } }] });
  await handleWebhook(new Request('http://x/api/webhook', { method: 'POST', body: raw, headers: { 'x-line-signature': createHmac('sha256', 'secret').update(raw).digest('base64') } }), bare);
  assert.match(lastReply().messages[0].text, /ยังไม่ได้ใส่แผนที่/);
});

test('the rich menu tiles cover the whole picture with no gaps', () => {
  const { size, areas, chatBarText } = richMenu(env);
  assert.ok(chatBarText.length <= 14);
  assert.equal(areas.reduce((n, a) => n + a.bounds.width * a.bounds.height, 0), size.width * size.height);
  assert.deepEqual(areas.map((a) => a.action.data || a.action.uri), ['a=mine', 'a=map', 'tel:020000000', 'a=contact']);
  const noPhone = richMenu({ ...env, WORKSHOP_PHONE: '' });
  assert.equal(noPhone.areas[2].action.data, 'a=contact');
});

test('installing the rich menu replaces only this demo\'s older menu', async () => {
  const from = calls.length;
  const r = await installRichMenu(env, Buffer.from('png'));
  assert.deepEqual(r, { richMenuId: 'rm-new', replaced: 1 });
  assert.deepEqual(calls.slice(from).map((c) => `${c.method} ${c.path}`), [
    'POST /v2/bot/richmenu/validate', 'GET /v2/bot/richmenu/list', 'POST /v2/bot/richmenu',
    'POST /v2/bot/richmenu/rm-new/content', 'POST /v2/bot/user/all/richmenu/rm-new', 'DELETE /v2/bot/richmenu/rm-old',
  ]);
});
