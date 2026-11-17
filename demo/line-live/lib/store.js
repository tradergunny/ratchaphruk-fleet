// PROTOTYPE. One JSON document holds the whole demo: linked LINE contacts, sent invitations, drivers' answers.
import { readFile, writeFile } from 'node:fs/promises';

const KEY = 'fleet-line-demo:state';
export const emptyState = () => ({ seq: 0, contacts: [], invites: {}, events: [] });
let memory = null;

export function makeStore(env = process.env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    const cmd = async (...args) => {
      const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(args) });
      if (!r.ok) throw new Error(`store ${r.status}`);
      return (await r.json()).result;
    };
    return {
      kind: 'redis',
      get: async () => { const v = await cmd('GET', KEY); return v ? JSON.parse(v) : emptyState(); },
      set: (s) => cmd('SET', KEY, JSON.stringify(s)),
    };
  }
  if (env.DEMO_STATE_FILE) {
    return {
      kind: 'file',
      get: async () => { try { return JSON.parse(await readFile(env.DEMO_STATE_FILE, 'utf8')); } catch { return emptyState(); } },
      set: (s) => writeFile(env.DEMO_STATE_FILE, JSON.stringify(s)),
    };
  }
  // Memory only works for tests and a single local process; serverless hosts need the Redis store above.
  return { kind: 'memory', get: async () => memory ?? emptyState(), set: async (s) => { memory = structuredClone(s); } };
}
