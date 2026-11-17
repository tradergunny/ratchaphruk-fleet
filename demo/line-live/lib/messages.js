// PROTOTYPE. Every message the LINE account sends, in one place, so wording and look stay consistent.
// Colours follow the mockup: blue for the Workshop, green for a confirmed Appointment.

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const DOW = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const DOWF = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
export const HALF = { am: 'ช่วงเช้า', pm: 'ช่วงบ่าย' };
const BLUE = '#0559c6', GREEN = '#04793a', INK = '#1d1d1f', MUTED = '#5c5d63', LINE = '#e6e6e9';

const day = (iso) => new Date(iso + 'T00:00:00Z');
export const fullDay = (iso) => { const d = day(iso); return `วัน${DOWF[d.getUTCDay()]}ที่ ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
export const shortDay = (iso) => { const d = day(iso); return `${DOW[d.getUTCDay()]} ${d.getUTCDate()}`; };
export const when = (x) => `${fullDay(x.date)} ${HALF[x.half]}`;
export const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
export const text = (t, quickReply) => ({ type: 'text', text: t, ...(quickReply ? { quickReply } : {}) });

/** The Workshop's own details, from the host's environment. Anything missing is simply left out of the messages. */
export function workshopFrom(env = process.env) {
  const coord = (v, lim) => { const s = clean(v, 20); const n = Number(s); return s && Number.isFinite(n) && Math.abs(n) <= lim ? n : null; };
  const lat = coord(env.WORKSHOP_LAT, 90), lng = coord(env.WORKSHOP_LNG, 180);
  const phone = clean(env.WORKSHOP_PHONE, 20).replace(/[^0-9+]/g, '');
  const ws = {
    name: clean(env.WORKSHOP_NAME, 40) || 'อู่ซ่อม',
    address: clean(env.WORKSHOP_ADDRESS, 100),
    hours: clean(env.WORKSHOP_HOURS, 60),
    phone: phone.length >= 3 ? phone : '',
    lat: lat !== null && lng !== null ? lat : null,
    lng: lat !== null && lng !== null ? lng : null,
  };
  ws.hasPin = ws.lat !== null;
  ws.mapsUrl = ws.hasPin ? `https://www.google.com/maps/search/?api=1&query=${ws.lat},${ws.lng}`
    : ws.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ws.address)}` : '';
  return ws;
}

// ---- small flex pieces ----
const t = (s, o = {}) => ({ type: 'text', text: s, wrap: true, color: INK, size: 'sm', ...o });
const row = (label, value) => ({ type: 'box', layout: 'baseline', spacing: 'md', contents: [
  t(label, { color: MUTED, flex: 2 }), t(value, { flex: 5 }),
] });
const sep = { type: 'separator', margin: 'lg', color: LINE };
const header = (label, color) => ({ type: 'box', layout: 'vertical', paddingAll: '16px', backgroundColor: color, contents: [
  t(label, { color: '#ffffff', weight: 'bold', size: 'md' }),
] });
const postback = (label, data, displayText, style = 'secondary', color) => ({ type: 'button', style, height: 'sm', ...(color ? { color } : {}),
  action: { type: 'postback', label, data, ...(displayText ? { displayText } : {}) } });
const link = (label, uri, style = 'secondary', color) => ({ type: 'button', style, height: 'sm', ...(color ? { color } : {}), action: { type: 'uri', label, uri } });
const footer = (buttons) => (buttons.length ? { footer: { type: 'box', layout: 'vertical', spacing: 'sm', contents: buttons } } : {});
const bubble = (altText, contents) => ({ type: 'flex', altText: altText.slice(0, 400), contents });

/** Buttons for finding and calling the Workshop. Only those the Workshop has configured. */
const reachButtons = (ws) => [
  ...(ws.mapsUrl ? [link('นำทางไปอู่', ws.mapsUrl)] : []),
  ...(ws.phone ? [link('โทรหาอู่', `tel:${ws.phone}`)] : []),
];

/** Quick replies under a plain message, so a lost driver always has a next tap. */
export const menuQuickReply = () => ({ items: [
  { type: 'action', action: { type: 'postback', label: 'นัดของฉัน', data: 'a=mine', displayText: 'นัดของฉัน' } },
  { type: 'action', action: { type: 'postback', label: 'แผนที่อู่', data: 'a=map', displayText: 'ขอแผนที่อู่' } },
  { type: 'action', action: { type: 'postback', label: 'ติดต่ออู่', data: 'a=contact', displayText: 'ติดต่ออู่' } },
] });

/** First message after someone adds the account, or unblocks it. */
export function welcome(name, ws, returning) {
  const hello = returning ? `ยินดีต้อนรับกลับค่ะ คุณ${name}` : `สวัสดีค่ะ คุณ${name}`;
  const step = (n, s) => ({ type: 'box', layout: 'baseline', spacing: 'md', contents: [
    t(String(n), { color: BLUE, weight: 'bold', flex: 0 }), t(s, { flex: 1 }),
  ] });
  return bubble(`${hello} บัญชีนี้ใช้แจ้งนัดเข้าซ่อมจาก${ws.name}`, {
    type: 'bubble',
    header: header(ws.name, BLUE),
    body: { type: 'box', layout: 'vertical', spacing: 'md', contents: [
      t(hello, { size: 'lg', weight: 'bold' }),
      t('เชื่อมต่อเรียบร้อยแล้วค่ะ บัญชีนี้ใช้แจ้งนัดรถเข้าซ่อม', { color: MUTED }),
      sep,
      step(1, 'เมื่ออู่นัดรถเข้าซ่อม จะมีข้อความแจ้งวันมาที่นี่'),
      step(2, 'กด "สะดวก" หรือ "เลือกวันอื่น" ได้ทันที ไม่ต้องพิมพ์'),
      step(3, 'ยืนยันแล้วจะได้ใบนัดพร้อมแผนที่ไปอู่'),
      sep,
      t('ดูนัด แผนที่ และเบอร์อู่ได้ตลอดจากเมนูด้านล่างค่ะ', { size: 'xs', color: MUTED }),
    ] },
  });
}

/** The invitation the Clerk sends. Two answers only: accept, or ask for another day. */
export function invitation(inv) {
  const greet = inv.name ? `เรียนคุณ${inv.name}` : 'สวัสดีค่ะ';
  const payer = inv.coopPays ? `${inv.coopName || 'สหกรณ์'}รับผิดชอบ` : '';
  return bubble(`อู่ขอนัดรถ ${inv.plate} ${when(inv)} สะดวกไหมคะ`, {
    type: 'bubble',
    header: header('นัดเข้าซ่อม · รอคำตอบ', BLUE),
    body: { type: 'box', layout: 'vertical', spacing: 'md', contents: [
      t(`${greet} อู่ขอนัดรถเข้าซ่อมค่ะ`, { color: MUTED }),
      t(when(inv), { size: 'xl', weight: 'bold' }),
      sep,
      { type: 'box', layout: 'vertical', spacing: 'sm', margin: 'lg', contents: [
        row('ทะเบียน', inv.plate),
        row('งาน', inv.work),
        ...(payer ? [row('ค่าใช้จ่าย', payer)] : []),
      ] },
      t('สะดวกไหมคะ', { margin: 'lg', weight: 'bold' }),
    ] },
    ...footer([
      postback('สะดวก', `a=ok&id=${inv.id}`, 'สะดวก', 'primary', GREEN),
      postback('เลือกวันอื่น', `a=pick&id=${inv.id}`, 'ขอเลือกวันอื่น'),
    ]),
  });
}

/** The appointment card a driver keeps once they have answered. */
export function ticket(inv, ws) {
  const place = [ws.name, ws.address].filter(Boolean).join('\n');
  return bubble(`ใบนัด: รถ ${inv.plate} ${when(inv)} ที่${ws.name}`, {
    type: 'bubble',
    header: header('ใบนัดเข้าซ่อม · ยืนยันแล้ว', GREEN),
    body: { type: 'box', layout: 'vertical', spacing: 'md', contents: [
      t(fullDay(inv.date), { size: 'xl', weight: 'bold' }),
      t(HALF[inv.half], { size: 'md', color: GREEN, weight: 'bold' }),
      sep,
      { type: 'box', layout: 'vertical', spacing: 'sm', margin: 'lg', contents: [
        row('ทะเบียน', inv.plate),
        row('งาน', inv.work),
        row('สถานที่', place),
        ...(ws.hours ? [row('เวลาทำการ', ws.hours)] : []),
      ] },
      t('เปลี่ยนแผน? กด "ขอเปลี่ยนวัน" หรือโทรหาอู่ได้ค่ะ', { size: 'xs', color: MUTED, margin: 'lg' }),
    ] },
    ...footer([...reachButtons(ws), postback('ขอเปลี่ยนวัน', `a=pick&id=${inv.id}`, 'ขอเปลี่ยนวัน')]),
  });
}

/** A map pin. LINE shows it as a tappable map, which opens the phone's own maps app. */
export const location = (ws) => (ws.hasPin
  ? { type: 'location', title: ws.name, address: ws.address || ws.name, latitude: ws.lat, longitude: ws.lng }
  : null);

/** Everything about reaching the Workshop, for the rich menu's "ติดต่ออู่". */
export function contact(ws) {
  const rows = [
    ...(ws.address ? [row('ที่อยู่', ws.address)] : []),
    ...(ws.hours ? [row('เวลาทำการ', ws.hours)] : []),
    ...(ws.phone ? [row('โทร', ws.phone)] : []),
  ];
  return bubble(`ติดต่อ${ws.name}`, {
    type: 'bubble',
    header: header(ws.name, BLUE),
    body: { type: 'box', layout: 'vertical', spacing: 'sm', contents: rows.length ? rows
      : [t('อู่ยังไม่ได้ใส่ที่อยู่และเบอร์โทรค่ะ', { color: MUTED })] },
    ...footer(reachButtons(ws)),
  });
}

/** Several appointments side by side. One appointment is sent as a single card. */
export const carousel = (altText, messages) => (messages.length === 1 ? messages[0]
  : bubble(altText, { type: 'carousel', contents: messages.map((m) => m.contents) }));
