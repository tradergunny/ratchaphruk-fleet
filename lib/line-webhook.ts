import { createHmac, timingSafeEqual } from "node:crypto";
import { createTranslator } from "next-intl";
import { tokenInMessage, redeemLineLink } from "@/lib/line-link";
import { splitPlate } from "@/lib/normalize";
import th from "@/messages/th.json";

/**
 * The Workshop's LINE Official Account calls POST /api/line/webhook with
 * what people do in its chat (issue 28). Today it does one thing: a message
 * that carries a link's secret (lib/line-link.ts) links that LINE user to the
 * car, and the reply says so, or why not, in Thai. Every other event is
 * ignored: adding the account, or typing anything else, links nobody.
 *
 * LINE signs the raw body with the channel secret (HMAC-SHA256, base64, in
 * x-line-signature). A request without a valid signature changes nothing.
 * The channel's secret and token come from the deployed product's settings
 * (issue 32), never from the repo.
 */

export type LineReply = (replyToken: string, text: string) => Promise<void>;

export function verifyLineSignature(raw: string, signature: string | null, secret: string): boolean {
  if (!secret || !signature) return false;
  const want = createHmac("sha256", secret).update(raw).digest();
  const got = Buffer.from(signature, "base64");
  return got.length === want.length && timingSafeEqual(got, want);
}

type LineEvent = {
  type?: string;
  replyToken?: string;
  source?: { type?: string; userId?: string };
  message?: { type?: string; text?: string };
};

const t = createTranslator({ locale: "th", messages: th, namespace: "lineLink.reply" });

/** The Thai reply to one message, or null when it is not about a link. */
export async function answerLineEvent(event: LineEvent): Promise<string | null> {
  if (event.type !== "message" || event.message?.type !== "text") return null;
  // Only a person's own chat: a group cannot stand for one person.
  if (event.source?.type !== "user" || !event.source.userId) return null;
  const token = tokenInMessage(event.message.text ?? "");
  if (!token) return null;
  const result = await redeemLineLink(token, event.source.userId);
  if (!result.ok) return t(result.reason);
  const { prefix, number } = splitPlate(result.plate);
  return t("linked", { plate: [prefix, number].filter(Boolean).join(" ") });
}

/**
 * Handle one webhook request. Returns the HTTP status for LINE: 401 for a
 * bad signature, 400 for a body that is not LINE's, 200 otherwise (LINE
 * retries anything else).
 */
export async function handleLineWebhook(
  raw: string,
  signature: string | null,
  { secret, reply }: { secret: string; reply: LineReply },
): Promise<number> {
  if (!verifyLineSignature(raw, signature, secret)) return 401;
  let events: LineEvent[];
  try {
    const body = JSON.parse(raw) as { events?: unknown };
    if (!Array.isArray(body.events)) return 400;
    events = body.events as LineEvent[];
  } catch {
    return 400;
  }
  // One after another: each may write, and the replies keep their order.
  for (const event of events) {
    const text = await answerLineEvent(event);
    if (text && event.replyToken) await reply(event.replyToken, text);
  }
  return 200;
}

/**
 * A reply through LINE's Messaging API, or nothing at all when the channel's
 * token is not set (locally, and until issue 32 connects the Workshop's own
 * account).
 */
export function lineReplier(accessToken: string | undefined): LineReply {
  const token = accessToken?.trim();
  if (!token) return async () => {};
  return async (replyToken, text) => {
    const response = await fetch("https://api.line.me/v2/bot/message/reply", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ replyToken, messages: [{ type: "text", text }] }),
    });
    if (!response.ok) console.error(`LINE reply failed: ${response.status}`);
  };
}
