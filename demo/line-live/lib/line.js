// PROTOTYPE. The few LINE Messaging API calls the demo needs, with no SDK.
import { createHmac, timingSafeEqual } from 'node:crypto';

export function makeLine(env = process.env) {
  const base = env.LINE_API_BASE || 'https://api.line.me';
  const token = env.LINE_CHANNEL_ACCESS_TOKEN, secret = env.LINE_CHANNEL_SECRET;
  const call = async (path, body) => {
    const r = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    if (!r.ok) throw Object.assign(new Error(`LINE ${r.status}: ${text.slice(0, 200)}`), { status: r.status });
    return text ? JSON.parse(text) : {};
  };
  return {
    configured: Boolean(token && secret),
    push: (to, messages) => call('/v2/bot/message/push', { to, messages }),
    reply: (replyToken, messages) => call('/v2/bot/message/reply', { replyToken, messages }),
    profile: (userId) => call(`/v2/bot/profile/${encodeURIComponent(userId)}`),
    // LINE signs the raw body with the channel secret (HMAC-SHA256, base64) in x-line-signature.
    verify(raw, signature) {
      if (!secret || !signature) return false;
      const want = createHmac('sha256', secret).update(raw).digest();
      const got = Buffer.from(signature, 'base64');
      return got.length === want.length && timingSafeEqual(got, want);
    },
  };
}
