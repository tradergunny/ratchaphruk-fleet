import { createHmac, timingSafeEqual } from "node:crypto";
import { createTranslator } from "next-intl";
import { askFromLine, askQuickReply, isAskWords, problemFromLine } from "@/lib/appointment-requests";
import { answerFromLine } from "@/lib/appointments";
import { tokenInMessage, redeemLineLink } from "@/lib/line-link";
import { text as textMessage, type LineMessage } from "@/lib/line-messages";
import { splitPlate } from "@/lib/normalize";
import th from "@/messages/th.json";

/**
 * The Workshop's LINE Official Account calls POST /api/line/webhook with
 * what people do in its chat. Two things, each answered in Thai:
 * - a message that carries a link's secret (lib/line-link.ts, issue 28)
 *   links that LINE user to the car, or the reply says why not;
 * - a tap on a button of an Appointment's invitation or card (a postback,
 *   lib/appointments.ts, issue 29) accepts it or asks for another day;
 * - "ขอนัดซ่อม", tapped or typed, and the buttons after it, ask for a repair
 *   day; the next message typed is the problem, which sends the request to
 *   staff (lib/appointment-requests.ts, issue 30).
 * Every other event is ignored: adding the account, or typing anything
 * else, links nobody and gets no reply. Nothing here starts a conversation:
 * a reply goes only to what the person just did.
 *
 * LINE signs the raw body with the channel secret (HMAC-SHA256, base64, in
 * x-line-signature). A request without a valid signature changes nothing.
 * The channel's secret and token come from the deployed product's settings
 * (issue 32), never from the repo.
 */

export type LineReply = (replyToken: string, messages: LineMessage[]) => Promise<void>;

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
  postback?: { data?: string };
};

const t = createTranslator({ locale: "th", messages: th, namespace: "lineLink.reply" });

/** The Thai reply to one event: none when it is about neither a link nor an Appointment. */
export async function answerLineEvent(event: LineEvent): Promise<LineMessage[]> {
  // Only a person's own chat: a group cannot stand for one person.
  if (event.source?.type !== "user" || !event.source.userId) return [];
  const userId = event.source.userId;
  if (event.type === "postback") {
    const data = event.postback?.data ?? "";
    if (new URLSearchParams(data).get("a") === "ask") return askFromLine(userId, data);
    return answerFromLine(userId, data);
  }
  if (event.type !== "message" || event.message?.type !== "text") return [];
  const typed = event.message.text ?? "";
  const token = tokenInMessage(typed);
  if (!token) {
    if (isAskWords(typed)) return askFromLine(userId, "a=ask");
    return problemFromLine(userId, typed);
  }
  const result = await redeemLineLink(token, userId);
  if (!result.ok) return [textMessage(t(result.reason))];
  const { prefix, number } = splitPlate(result.plate);
  // Linked: they can ask for a repair day straight away.
  return [textMessage(t("linked", { plate: [prefix, number].filter(Boolean).join(" ") }), askQuickReply())];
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
    const messages = await answerLineEvent(event);
    // LINE takes at most five messages in one reply.
    if (messages.length > 0 && event.replyToken) await reply(event.replyToken, messages.slice(0, 5));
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
  return async (replyToken, messages) => {
    const response = await fetch("https://api.line.me/v2/bot/message/reply", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ replyToken, messages }),
    });
    if (!response.ok) console.error(`LINE reply failed: ${response.status}`);
  };
}
