// PROTOTYPE. The live half of the Appointment mockup: send an invitation on LINE, record the driver's answer.
// The calendar page stays the owner of Appointments. This server only knows what it sent and what came back.
import { createHash } from 'node:crypto';
import { makeLine } from './line.js';
import { makeStore, emptyState } from './store.js';
import * as M from './messages.js';

const { clean, text, when, fullDay, shortDay, HALF } = M;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
// The browser never sees a LINE userId, only this short stand-in.
const contactId = (userId) => createHash('sha256').update(userId).digest('hex').slice(0, 10);
const allowed = (request, env) => Boolean(env.DEMO_KEY) && request.headers.get('x-demo-key') === env.DEMO_KEY;

function addEvent(state, e) {
  state.seq += 1;
  state.events.push({ seq: state.seq, at: Date.now(), ...e });
  state.events = state.events.slice(-200);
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
  // A named contact must still be linked: never fall back to someone else's phone.
  const contact = b.to ? state.contacts.find((c) => contactId(c.userId) === b.to) : state.contacts.at(-1);
  if (!contact) return json({ error: 'no-contact' }, 409);
  try { await line.push(contact.userId, [M.invitation(inv)]); }
  catch (e) { return json({ error: 'line', detail: e.message }, 502); }
  state.invites[inv.id] = { ...inv, to: contact.userId, sentAt: Date.now(), status: 'waiting' };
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
  if (!userId) return { contact: null, isNew: false };
  let name = 'ผู้ใช้ LINE';
  try { name = clean((await line.profile(userId)).displayName, 40) || name; } catch { /* a blocked or unknown profile still links */ }
  const had = state.contacts.find((c) => c.userId === userId);
  const contact = { ...had, userId, name, at: Date.now() };
  state.contacts = state.contacts.filter((c) => c.userId !== userId).concat(contact).slice(-10);
  return { contact, isNew: !had };
}

/** The driver's appointment card, followed by a map pin when the Workshop has set one. */
const confirmed = (head, inv, ws) => [text(head), M.ticket(inv, ws), M.location(ws)].filter(Boolean);

/** Answers to buttons: those on an invitation or appointment card, and those on the rich menu. */
function onPostback(state, ev, userId, ws) {
  const p = new URLSearchParams(ev.postback?.data || ''), a = p.get('a');

  // Rich menu and quick replies: these do not need an invitation.
  if (a === 'mine') {
    const mine = Object.values(state.invites).filter((i) => i.to === userId)
      .sort((x, y) => (x.date + x.half).localeCompare(y.date + y.half)).slice(-5);
    if (!mine.length) return [text('ตอนนี้ยังไม่มีนัดค่ะ เมื่ออู่นัดรถเข้าซ่อม จะมีข้อความแจ้งทางนี้', M.menuQuickReply())];
    const cards = mine.map((i) => (i.status === 'confirmed' ? M.ticket(i, ws) : M.invitation(i)));
    return [M.carousel(`นัดของคุณ ${mine.length} รายการ`, cards)];
  }
  if (a === 'map') {
    const pin = M.location(ws);
    if (pin) return [pin, M.contact(ws)];
    return [ws.mapsUrl ? M.contact(ws) : text('อู่ยังไม่ได้ใส่แผนที่ค่ะ กรุณาสอบถามที่เคาน์เตอร์อู่')];
  }
  if (a === 'contact') return [M.contact(ws)];

  const inv = state.invites[p.get('id')];
  if (!inv) return [text('นัดนี้ไม่อยู่ในระบบแล้วค่ะ กรุณาติดต่อเคาน์เตอร์อู่', M.menuQuickReply())];
  if (inv.to !== userId) return [text('นัดนี้ส่งถึงบัญชีอื่นค่ะ กรุณาติดต่อเคาน์เตอร์อู่')];

  if (a === 'ok') {
    // A second tap, or LINE delivering the same tap again, must not record a second answer.
    if (inv.status === 'confirmed') return confirmed('นัดนี้ยืนยันไว้แล้วค่ะ ใบนัดอยู่ด้านล่าง', inv, ws);
    inv.status = 'confirmed';
    addEvent(state, { id: inv.id, type: 'ok', date: inv.date, half: inv.half });
    return confirmed(`ขอบคุณค่ะ ยืนยันนัดแล้ว พบกัน${when(inv)}`, inv, ws);
  }
  if (a === 'pick') {
    const items = inv.days.flatMap((d) => ['am', 'pm'].filter((h) => !(d === inv.date && h === inv.half)).map((h) => ({
      type: 'action',
      action: { type: 'postback', label: `${shortDay(d)} ${h === 'am' ? 'เช้า' : 'บ่าย'}`, data: `a=move&id=${inv.id}&d=${d}&h=${h}`, displayText: `ขอเป็น${fullDay(d)} ${HALF[h]}` },
    }))).slice(0, 13);
    if (!items.length) return [text('ขณะนี้ไม่มีช่วงอื่นให้เลือกค่ะ กรุณาโทรหาอู่', M.menuQuickReply())];
    return [text('เลือกวันที่สะดวกจากปุ่มด้านล่างได้เลยค่ะ 👇', { items })];
  }
  if (a === 'move') {
    const d = p.get('d'), h = p.get('h') === 'pm' ? 'pm' : 'am';
    if (!inv.days.includes(d)) return [text('เลือกช่วงนี้ไม่ได้ค่ะ กรุณากด "เลือกวันอื่น" อีกครั้ง')];
    if (inv.status === 'confirmed' && inv.date === d && inv.half === h) return confirmed('นัดนี้ยืนยันไว้แล้วค่ะ ใบนัดอยู่ด้านล่าง', inv, ws);
    inv.date = d; inv.half = h; inv.status = 'confirmed';
    addEvent(state, { id: inv.id, type: 'move', date: d, half: h });
    return confirmed(`เลื่อนนัดเป็น${when(inv)} แล้วค่ะ`, inv, ws);
  }
  return [];
}

const HELP_EVERY = 10 * 60 * 1000;

/** POST /api/webhook — LINE calls this when someone adds the account, sends a message or taps a button. */
export async function handleWebhook(request, env = process.env) {
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const line = makeLine(env), raw = await request.text();
  // One line per call, with no ids or message text, so a failed setup can be diagnosed from the host's logs.
  if (!line.verify(raw, request.headers.get('x-line-signature'))) {
    console.warn('webhook: signature mismatch', { hasSignature: request.headers.has('x-line-signature'), secret: line.secretShape, bytes: raw.length });
    return json({ error: 'signature' }, 401);
  }
  let events; try { events = JSON.parse(raw).events || []; } catch { return json({ error: 'body' }, 400); }
  console.log('webhook: accepted', { events: events.map((e) => e.type), store: makeStore(env).kind });
  if (!events.length) return json({ ok: true }); // the console's "Verify" button sends none
  const store = makeStore(env), state = await store.get(), ws = M.workshopFrom(env);
  for (const ev of events) {
    const userId = ev.source?.type === 'user' ? ev.source.userId : null;
    let messages = [];
    if (ev.type === 'unfollow') { state.contacts = state.contacts.filter((c) => c.userId !== userId); continue; }
    if (ev.type === 'follow') {
      const { contact } = await remember(state, line, userId);
      if (contact) messages = [M.welcome(contact.name, ws, Boolean(ev.follow?.isUnblocked))];
    } else if (ev.type === 'message') {
      const { contact, isNew } = await remember(state, line, userId);
      if (isNew && contact) messages = [M.welcome(contact.name, ws, false)];
      // Nobody reads this chat, so say so, at most once every ten minutes per person.
      else if (contact && Date.now() - (contact.helpAt || 0) > HELP_EVERY) {
        contact.helpAt = Date.now();
        const call = ws.phone ? ` หากต้องการคุยกับเจ้าหน้าที่ โทร ${ws.phone}` : ' หากต้องการคุยกับเจ้าหน้าที่ กรุณาโทรหาอู่';
        messages = [text(`ช่องนี้ใช้แจ้งนัดอัตโนมัติ ยังไม่มีเจ้าหน้าที่อ่านข้อความค่ะ${call}`, M.menuQuickReply())];
      }
    } else if (ev.type === 'postback') {
      await remember(state, line, userId);
      messages = onPostback(state, ev, userId, ws);
    }
    if (messages.length && ev.replyToken) {
      try { await line.reply(ev.replyToken, messages.slice(0, 5)); } catch (e) { console.error('reply failed', e.message); }
    }
  }
  await store.set(state);
  console.log('webhook: saved', { contacts: state.contacts.length });
  return json({ ok: true });
}
