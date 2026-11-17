// PROTOTYPE. The live half of the Appointment mockup: send an invitation on LINE, record the driver's answer.
// The calendar page stays the owner of Appointments. This server only knows what it sent and what came back.
import { createHash } from 'node:crypto';
import { makeLine } from './line.js';
import { makeStore, emptyState } from './store.js';

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const DOW = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const DOWF = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const HALF = { am: 'ช่วงเช้า', pm: 'ช่วงบ่าย' };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const day = (iso) => new Date(iso + 'T00:00:00Z');
const fullDay = (iso) => { const d = day(iso); return `วัน${DOWF[d.getUTCDay()]}ที่ ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
const shortDay = (iso) => { const d = day(iso); return `${DOW[d.getUTCDay()]} ${d.getUTCDate()}`; };
const when = (x) => `${fullDay(x.date)} ${HALF[x.half]}`;

const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const text = (t) => ({ type: 'text', text: t });
const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
// The browser never sees a LINE userId, only this short stand-in.
const contactId = (userId) => createHash('sha256').update(userId).digest('hex').slice(0, 10);
const allowed = (request, env) => Boolean(env.DEMO_KEY) && request.headers.get('x-demo-key') === env.DEMO_KEY;

function addEvent(state, e) {
  state.seq += 1;
  state.events.push({ seq: state.seq, at: Date.now(), ...e });
  state.events = state.events.slice(-200);
}

function inviteMessage(inv) {
  return {
    type: 'flex',
    altText: `อู่ขอนัดรถ ${inv.plate} ${when(inv)} สะดวกไหมคะ`,
    contents: {
      type: 'bubble',
      body: { type: 'box', layout: 'vertical', spacing: 'md', contents: [
        { type: 'text', text: 'นัดเข้าซ่อม', weight: 'bold', size: 'sm', color: '#0559c6' },
        { type: 'text', text: `เรียนคุณ${inv.name} อู่ขอนัดรถ ${inv.plate} เข้า${inv.work}`, wrap: true },
        { type: 'text', text: when(inv), weight: 'bold', size: 'lg', wrap: true },
        ...(inv.coopPays ? [{ type: 'text', text: `รายการนี้${inv.coopName}รับผิดชอบค่าใช้จ่าย`, size: 'sm', color: '#5c5d63', wrap: true }] : []),
        { type: 'text', text: 'สะดวกไหมคะ', wrap: true },
      ] },
      footer: { type: 'box', layout: 'vertical', spacing: 'sm', contents: [
        { type: 'button', style: 'primary', color: '#04793a', action: { type: 'postback', label: 'สะดวก', data: `a=ok&id=${inv.id}`, displayText: 'สะดวก' } },
        { type: 'button', style: 'secondary', action: { type: 'postback', label: 'เลือกวันอื่น', data: `a=pick&id=${inv.id}`, displayText: 'ขอเลือกวันอื่น' } },
      ] },
    },
  };
}

/** POST /api/invite — the Clerk sends an Appointment's invitation to a linked LINE contact. */
export async function handleInvite(request, env = process.env) {
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  if (!allowed(request, env)) return json({ error: 'key' }, 401);
  const line = makeLine(env), store = makeStore(env);
  if (!line.configured) return json({ error: 'line-not-configured' }, 503);
  let b; try { b = await request.json(); } catch { return json({ error: 'body' }, 400); }
  const inv = {
    id: clean(b.id, 20), plate: clean(b.plate, 20), name: clean(b.name, 40), work: clean(b.work, 160),
    date: clean(b.date, 10), half: b.half === 'pm' ? 'pm' : 'am', coopPays: Boolean(b.coopPays), coopName: clean(b.coopName, 40),
    days: Array.isArray(b.days) ? b.days.map((d) => clean(d, 10)).filter((d) => ISO.test(d)).slice(0, 6) : [],
  };
  if (!/^[A-Za-z0-9-]{1,20}$/.test(inv.id) || !inv.plate || !inv.work || !ISO.test(inv.date)) return json({ error: 'fields' }, 400);
  const state = await store.get();
  const contact = state.contacts.find((c) => contactId(c.userId) === b.to) || state.contacts.at(-1);
  if (!contact) return json({ error: 'no-contact' }, 409);
  try { await line.push(contact.userId, [inviteMessage(inv)]); }
  catch (e) { return json({ error: 'line', detail: e.message }, 502); }
  state.invites[inv.id] = { ...inv, to: contact.userId, sentAt: Date.now() };
  addEvent(state, { id: inv.id, type: 'sent', to: contact.name });
  await store.set(state);
  return json({ ok: true, to: contact.name, seq: state.seq });
}

/** GET /api/state?since=N — what the calendar polls: linked contacts and answers newer than N. */
export async function handleState(request, env = process.env) {
  if (!allowed(request, env)) return json({ error: 'key' }, 401);
  const state = await makeStore(env).get();
  const since = Number(new URL(request.url).searchParams.get('since')) || 0;
  return json({
    line: makeLine(env).configured,
    contacts: state.contacts.map((c) => ({ id: contactId(c.userId), name: c.name })),
    events: state.events.filter((e) => e.seq > since),
    seq: state.seq,
  });
}

/** POST /api/reset — forget invitations and answers before a fresh run. Linked contacts stay unless ?all=1. */
export async function handleReset(request, env = process.env) {
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  if (!allowed(request, env)) return json({ error: 'key' }, 401);
  const store = makeStore(env), old = await store.get(), next = emptyState();
  if (new URL(request.url).searchParams.get('all') !== '1') next.contacts = old.contacts;
  next.seq = old.seq; // never reuse a number the page has already seen
  await store.set(next);
  return json({ ok: true, seq: next.seq });
}

async function remember(state, line, userId) {
  if (!userId) return false;
  let name = 'ผู้ใช้ LINE';
  try { name = clean((await line.profile(userId)).displayName, 40) || name; } catch { /* a blocked or unknown profile still links */ }
  const had = state.contacts.find((c) => c.userId === userId);
  state.contacts = state.contacts.filter((c) => c.userId !== userId).concat({ userId, name, at: Date.now() }).slice(-10);
  return !had;
}

async function onPostback(state, ev) {
  const p = new URLSearchParams(ev.postback?.data || ''), inv = state.invites[p.get('id')];
  if (!inv) return [text('นัดนี้ไม่อยู่ในระบบแล้วค่ะ กรุณาติดต่อเคาน์เตอร์อู่')];
  if (p.get('a') === 'ok') {
    addEvent(state, { id: inv.id, type: 'ok', date: inv.date, half: inv.half });
    return [text(`ยืนยันนัดแล้วค่ะ พบกัน${when(inv)}ที่อู่นะคะ`)];
  }
  if (p.get('a') === 'pick') {
    const items = inv.days.flatMap((d) => ['am', 'pm'].filter((h) => !(d === inv.date && h === inv.half)).map((h) => ({
      type: 'action',
      action: { type: 'postback', label: `${shortDay(d)} ${h === 'am' ? 'เช้า' : 'บ่าย'}`, data: `a=move&id=${inv.id}&d=${d}&h=${h}`, displayText: `ขอเป็น${fullDay(d)} ${HALF[h]}` },
    }))).slice(0, 13);
    if (!items.length) return [text('ขณะนี้ไม่มีช่วงอื่นให้เลือกค่ะ กรุณาติดต่อเคาน์เตอร์อู่')];
    return [{ ...text('เลือกช่วงที่สะดวกได้เลยค่ะ'), quickReply: { items } }];
  }
  if (p.get('a') === 'move') {
    const d = p.get('d'), h = p.get('h') === 'pm' ? 'pm' : 'am';
    if (!inv.days.includes(d)) return [text('เลือกช่วงนี้ไม่ได้ค่ะ กรุณากด "เลือกวันอื่น" อีกครั้ง')];
    inv.date = d; inv.half = h;
    addEvent(state, { id: inv.id, type: 'move', date: d, half: h });
    return [text(`เลื่อนนัดเป็น${when(inv)} แล้วค่ะ พบกันที่อู่นะคะ`)];
  }
  return [];
}

/** POST /api/webhook — LINE calls this when someone adds the account, sends a message or taps a button. */
export async function handleWebhook(request, env = process.env) {
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const line = makeLine(env), raw = await request.text();
  // One line per call, with no ids or message text, so a failed setup can be diagnosed from the host's logs.
  if (!line.verify(raw, request.headers.get('x-line-signature'))) {
    console.warn('webhook: signature mismatch', { hasSignature: request.headers.has('x-line-signature'), secretSet: Boolean(env.LINE_CHANNEL_SECRET), bytes: raw.length });
    return json({ error: 'signature' }, 401);
  }
  let events; try { events = JSON.parse(raw).events || []; } catch { return json({ error: 'body' }, 400); }
  console.log('webhook: accepted', { events: events.map((e) => e.type), store: makeStore(env).kind });
  if (!events.length) return json({ ok: true }); // the console's "Verify" button sends none
  const store = makeStore(env), state = await store.get();
  for (const ev of events) {
    const userId = ev.source?.type === 'user' ? ev.source.userId : null;
    let messages = [];
    if (ev.type === 'unfollow') { state.contacts = state.contacts.filter((c) => c.userId !== userId); continue; }
    if (ev.type === 'follow' || ev.type === 'message') {
      const isNew = await remember(state, line, userId);
      if (isNew || ev.type === 'follow') messages = [text('เชื่อมต่อกับอู่ซ่อมแล้วค่ะ เมื่ออู่นัดรถเข้าซ่อม จะมีข้อความแจ้งทางนี้')];
    } else if (ev.type === 'postback') {
      await remember(state, line, userId);
      messages = await onPostback(state, ev);
    }
    if (messages.length && ev.replyToken) {
      try { await line.reply(ev.replyToken, messages); } catch (e) { console.error('reply failed', e.message); }
    }
  }
  await store.set(state);
  console.log('webhook: saved', { contacts: state.contacts.length });
  return json({ ok: true });
}
