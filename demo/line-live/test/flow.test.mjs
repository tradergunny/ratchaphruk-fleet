// The whole live path against a stand-in for LINE: link a phone, invite, accept, pick another day.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { handleInvite, handleState, handleReset, handleWebhook } from '../lib/core.js';

const calls = [];
let stub, env;
before(async () => {
  stub = createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    calls.push({ path: req.url, auth: req.headers.authorization, body: chunks.length ? JSON.parse(Buffer.concat(chunks)) : null });
    res.setHeader('content-type', 'application/json');
    res.end(req.url.startsWith('/v2/bot/profile/') ? JSON.stringify({ displayName: 'สมชาย' }) : '{}');
  });
  await new Promise((r) => stub.listen(0, r));
  env = { LINE_CHANNEL_SECRET: 'secret', LINE_CHANNEL_ACCESS_TOKEN: 'token', DEMO_KEY: 'key', LINE_API_BASE: `http://localhost:${stub.address().port}` };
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
  assert.match(flat, /สหกรณ์ราชพฤกษ์รับผิดชอบค่าใช้จ่าย/);
  assert.deepEqual(push.body.messages[0].contents.footer.contents.map((b) => b.action.data), ['a=ok&id=A-312', 'a=pick&id=A-312']);
});

test('tapping "สะดวก" records the answer and replies', async () => {
  const before = (await state()).seq;
  await hook([{ type: 'postback', source: user, replyToken: 'r1', postback: { data: 'a=ok&id=A-312' } }]);
  const s = await state(before);
  assert.deepEqual(s.events.map((e) => [e.id, e.type, e.date, e.half]), [['A-312', 'ok', '2026-11-09', 'pm']]);
  assert.match(lastReply().messages[0].text, /ยืนยันนัดแล้วค่ะ/);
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
