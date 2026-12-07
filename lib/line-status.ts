/**
 * Is the Workshop's own LINE Official Account connected (issue 32)? A read-
 * only check the Manager opens after the owner has put the channel's values
 * into the deployed product's settings.
 *
 * It asks LINE two questions with the channel's token, both reads: which
 * account the token belongs to (GET /v2/bot/info) and where LINE sends its
 * webhook (GET /v2/bot/channel/webhook/endpoint). Nothing is sent to anyone,
 * and the token and secret never appear in what it returns: only whether
 * they are set and whether LINE accepted the token.
 */

export type LineSettings = {
  basicId: string | undefined;
  secret: string | undefined;
  accessToken: string | undefined;
};

export type LineStatus = {
  /** LINE_OA_BASIC_ID, as set: the account drivers are sent to. Not secret. */
  basicId: string | null;
  secretSet: boolean;
  /** missing: no token set. refused: LINE said no. unreachable: no answer from LINE. */
  token: "missing" | "refused" | "unreachable" | "ok";
  /** The account the token belongs to, when LINE accepted it. */
  account: { basicId: string; displayName: string } | null;
  /** True when LINE_OA_BASIC_ID names the same account as the token. Null when either is unknown. */
  basicIdMatches: boolean | null;
  /** Where LINE sends its webhook, and whether "Use webhook" is on. Null when not known. */
  webhook: { endpoint: string; active: boolean } | null;
  /** True when that address is this product's own webhook. Null when not known. */
  webhookMatches: boolean | null;
};

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const API = "https://api.line.me/v2/bot";

/** Basic IDs are compared without their @ and case, as people type them either way. */
const sameBasicId = (a: string, b: string) => a.replace(/^@/, "").toLowerCase() === b.replace(/^@/, "").toLowerCase();

export async function lineConnectionStatus(
  settings: LineSettings,
  expectedWebhook: string,
  fetchFn: Fetch = fetch,
): Promise<LineStatus> {
  const basicId = settings.basicId?.trim() || null;
  const token = settings.accessToken?.trim();
  const status: LineStatus = {
    basicId,
    secretSet: Boolean(settings.secret?.trim()),
    token: token ? "ok" : "missing",
    account: null,
    basicIdMatches: null,
    webhook: null,
    webhookMatches: null,
  };
  if (!token) return status;

  const get = async (path: string): Promise<Response | null> => {
    try {
      return await fetchFn(`${API}${path}`, {
        method: "GET",
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
    } catch {
      return null;
    }
  };

  const info = await get("/info");
  if (!info) return { ...status, token: "unreachable" };
  if (info.status === 401 || info.status === 403) return { ...status, token: "refused" };
  if (!info.ok) return { ...status, token: "unreachable" };
  const bot = (await info.json().catch(() => ({}))) as { basicId?: unknown; displayName?: unknown };
  if (typeof bot.basicId === "string") {
    status.account = { basicId: bot.basicId, displayName: typeof bot.displayName === "string" ? bot.displayName : "" };
    if (basicId) status.basicIdMatches = sameBasicId(basicId, bot.basicId);
  }

  const hook = await get("/channel/webhook/endpoint");
  if (hook?.ok) {
    const body = (await hook.json().catch(() => ({}))) as { endpoint?: unknown; active?: unknown };
    if (typeof body.endpoint === "string") {
      status.webhook = { endpoint: body.endpoint, active: body.active === true };
      status.webhookMatches = body.endpoint.replace(/\/+$/, "") === expectedWebhook.replace(/\/+$/, "");
    }
  }
  return status;
}

/** True when everything the product needs from LINE is in place. */
export const lineReady = (s: LineStatus) =>
  s.secretSet &&
  s.token === "ok" &&
  s.basicIdMatches === true &&
  s.webhookMatches === true &&
  s.webhook?.active === true;
