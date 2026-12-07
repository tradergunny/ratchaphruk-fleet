import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/line/webhook/route";
import { handleLineWebhook } from "@/lib/line-webhook";
import { lineConnectionStatus, lineReady } from "@/lib/line-status";
import { can, ROLES } from "@/lib/permissions";

/**
 * Issue 32: connecting the Workshop's own LINE Official Account. The check
 * the Manager opens only reads from LINE and never gives back the token or
 * the secret; LINE's own "Verify" button gets 200 and changes nothing. LINE
 * is never called here: every answer below is made up.
 */

const TOKEN = "made-up-channel-access-token";
const SECRET = "made-up-channel-secret";
const WEBHOOK = "https://fleet.example.test/api/line/webhook";
const settings = { basicId: "@123abcde", secret: SECRET, accessToken: TOKEN };

type Call = { url: string; init: RequestInit };

/** A stand-in for LINE that answers the two reads, and records every call. */
function fakeLine(answers: { info?: Response | Error; endpoint?: Response }) {
  const calls: Call[] = [];
  const fetchFn = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (url.endsWith("/v2/bot/info")) {
      if (answers.info instanceof Error) throw answers.info;
      return answers.info ?? Response.json({ basicId: "@123abcde", displayName: "อู่ตัวอย่าง" });
    }
    if (url.endsWith("/v2/bot/channel/webhook/endpoint")) {
      return answers.endpoint ?? Response.json({ endpoint: WEBHOOK, active: true });
    }
    return new Response(null, { status: 404 });
  };
  return { calls, fetchFn };
}

describe("the Manager's LINE check", () => {
  it("reports a full connection, asking LINE only with GETs", async () => {
    const { calls, fetchFn } = fakeLine({});
    const status = await lineConnectionStatus(settings, WEBHOOK, fetchFn);
    expect(status).toEqual({
      basicId: "@123abcde",
      secretSet: true,
      token: "ok",
      account: { basicId: "@123abcde", displayName: "อู่ตัวอย่าง" },
      basicIdMatches: true,
      webhook: { endpoint: WEBHOOK, active: true },
      webhookMatches: true,
    });
    expect(lineReady(status)).toBe(true);
    expect(calls.map((c) => c.url)).toEqual([
      "https://api.line.me/v2/bot/info",
      "https://api.line.me/v2/bot/channel/webhook/endpoint",
    ]);
    // Nothing is pushed, replied or changed: every call is a read.
    for (const call of calls) expect(call.init.method).toBe("GET");
  });

  it("never gives back the token or the secret", async () => {
    const { fetchFn } = fakeLine({});
    const text = JSON.stringify(await lineConnectionStatus(settings, WEBHOOK, fetchFn));
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain(SECRET);
  });

  it("with no token, asks LINE nothing", async () => {
    const { calls, fetchFn } = fakeLine({});
    const status = await lineConnectionStatus({ basicId: undefined, secret: "", accessToken: "  " }, WEBHOOK, fetchFn);
    expect(status).toMatchObject({ basicId: null, secretSet: false, token: "missing", account: null });
    expect(calls).toEqual([]);
    expect(lineReady(status)).toBe(false);
  });

  it("says when LINE refuses the token, or does not answer", async () => {
    const refused = fakeLine({ info: new Response(null, { status: 401 }) });
    expect((await lineConnectionStatus(settings, WEBHOOK, refused.fetchFn)).token).toBe("refused");
    expect(refused.calls).toHaveLength(1);
    const down = fakeLine({ info: new Error("no answer") });
    expect((await lineConnectionStatus(settings, WEBHOOK, down.fetchFn)).token).toBe("unreachable");
    const broken = fakeLine({ info: new Response(null, { status: 500 }) });
    expect((await lineConnectionStatus(settings, WEBHOOK, broken.fetchFn)).token).toBe("unreachable");
  });

  it("catches a token from another account than LINE_OA_BASIC_ID", async () => {
    const { fetchFn } = fakeLine({ info: Response.json({ basicId: "@999zzzzz", displayName: "บัญชีอื่น" }) });
    const status = await lineConnectionStatus(settings, WEBHOOK, fetchFn);
    expect(status.basicIdMatches).toBe(false);
    expect(lineReady(status)).toBe(false);
    // The @ and the case do not matter.
    const same = fakeLine({ info: Response.json({ basicId: "@123ABCDE", displayName: "x" }) });
    expect((await lineConnectionStatus({ ...settings, basicId: "123abcde" }, WEBHOOK, same.fetchFn)).basicIdMatches).toBe(true);
  });

  it("catches a webhook pointed elsewhere, or switched off", async () => {
    const elsewhere = fakeLine({ endpoint: Response.json({ endpoint: "https://other.example.test/api/webhook", active: true }) });
    expect((await lineConnectionStatus(settings, WEBHOOK, elsewhere.fetchFn)).webhookMatches).toBe(false);
    const off = fakeLine({ endpoint: Response.json({ endpoint: `${WEBHOOK}/`, active: false }) });
    const status = await lineConnectionStatus(settings, WEBHOOK, off.fetchFn);
    expect(status.webhookMatches).toBe(true);
    expect(status.webhook?.active).toBe(false);
    expect(lineReady(status)).toBe(false);
  });

  it("is the Manager's alone", () => {
    expect(ROLES.filter((role) => can(role, "line.connection"))).toEqual(["MANAGER"]);
  });
});

describe("LINE's Verify button", () => {
  // The LINE console's Verify sends a signed body with no events.
  const verify = JSON.stringify({ destination: "Uffffffffffffffffffffffffffffffff", events: [] });
  const sign = (raw: string, secret = SECRET) => createHmac("sha256", secret).update(raw).digest("base64");

  afterEach(() => vi.unstubAllEnvs());

  it("gets 200 and no reply", async () => {
    const reply = vi.fn(async () => {});
    expect(await handleLineWebhook(verify, sign(verify), { secret: SECRET, reply })).toBe(200);
    expect(reply).not.toHaveBeenCalled();
  });

  it("gets 200 from the deployed route once the secret is set, and 503 before", async () => {
    const request = (signature: string) =>
      new Request("https://fleet.example.test/api/line/webhook", {
        method: "POST",
        headers: { "x-line-signature": signature },
        body: verify,
      });
    vi.stubEnv("LINE_CHANNEL_SECRET", "");
    expect((await POST(request(sign(verify)))).status).toBe(503);
    vi.stubEnv("LINE_CHANNEL_SECRET", SECRET);
    vi.stubEnv("LINE_CHANNEL_ACCESS_TOKEN", "");
    expect((await POST(request(sign(verify)))).status).toBe(200);
    // Signed with another secret: the channel's secret in Vercel is not this channel's.
    expect((await POST(request(sign(verify, "another-secret")))).status).toBe(401);
  });
});
