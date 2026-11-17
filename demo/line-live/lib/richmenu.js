// PROTOTYPE. The rich menu: the four big buttons under the chat. Picture: richmenu/richmenu.jpg (2500 × 1686).
// Tap areas match richmenu/template.html: one full-width tile on top, three tiles below.
import { workshopFrom } from './messages.js';

export const MENU_NAME = 'fleet-demo-menu';

export function richMenu(env = process.env) {
  const ws = workshopFrom(env);
  const pb = (data, displayText) => ({ type: 'postback', data, displayText });
  return {
    size: { width: 2500, height: 1686 },
    selected: true, // open by default, so a driver sees the buttons without hunting for them
    name: MENU_NAME,
    chatBarText: 'เมนูนัดซ่อม',
    areas: [
      { bounds: { x: 0, y: 0, width: 2500, height: 843 }, action: pb('a=mine', 'นัดของฉัน') },
      { bounds: { x: 0, y: 843, width: 833, height: 843 }, action: pb('a=map', 'ขอแผนที่อู่') },
      // A phone number dials straight away. Without one, the button shows the contact card instead.
      { bounds: { x: 833, y: 843, width: 834, height: 843 }, action: ws.phone ? { type: 'uri', uri: `tel:${ws.phone}` } : pb('a=contact', 'ติดต่ออู่') },
      { bounds: { x: 1667, y: 843, width: 833, height: 843 }, action: pb('a=contact', 'ติดต่ออู่') },
    ],
  };
}

/** Replace this demo's rich menu with a fresh one and make it everyone's default. Other menus are left alone. */
export async function installRichMenu(env, image, type = 'image/png') {
  const tidy = (v) => (v || '').trim().replace(/^["']|["']$/g, '');
  const token = tidy(env.LINE_CHANNEL_ACCESS_TOKEN);
  if (!token) throw new Error('LINE_CHANNEL_ACCESS_TOKEN is not set');
  const api = env.LINE_API_BASE || 'https://api.line.me', data = env.LINE_API_BASE || 'https://api-data.line.me';
  const call = async (url, method, body, type = 'application/json') => {
    const r = await fetch(url, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': type } : {}) }, body });
    const t = await r.text();
    if (!r.ok) throw new Error(`${method} ${url.replace(/^https?:\/\/[^/]+/, '')} → ${r.status} ${t.slice(0, 300)}`);
    return t ? JSON.parse(t) : {};
  };
  const menu = richMenu(env);
  await call(`${api}/v2/bot/richmenu/validate`, 'POST', JSON.stringify(menu));
  const old = (await call(`${api}/v2/bot/richmenu/list`, 'GET')).richmenus?.filter((m) => m.name === MENU_NAME) || [];
  const { richMenuId } = await call(`${api}/v2/bot/richmenu`, 'POST', JSON.stringify(menu));
  await call(`${data}/v2/bot/richmenu/${richMenuId}/content`, 'POST', image, type);
  await call(`${api}/v2/bot/user/all/richmenu/${richMenuId}`, 'POST');
  for (const m of old) await call(`${api}/v2/bot/richmenu/${m.richMenuId}`, 'DELETE');
  return { richMenuId, replaced: old.length };
}
