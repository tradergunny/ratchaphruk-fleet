import { createTranslator } from "next-intl";
import { formatDayMonth, formatDayShort, formatWeekday } from "@/lib/dates";
import type { HalfDay } from "@/lib/generated/prisma/enums";
import { splitPlate } from "@/lib/normalize";
import th from "@/messages/th.json";

/**
 * What the Workshop's LINE Official Account sends a driver about an
 * Appointment (issue 29), in Thai. The wording and the cards follow the LINE
 * demo shown to the workshop (demo/line-live/lib/messages.js); the words
 * themselves live in messages/th.json (appointments.line).
 *
 * Nothing here sends anything: linePusher() and lineReplier() do, and only
 * with the channel's token (issue 32).
 */

/** One LINE message object, as the Messaging API takes it. */
export type LineMessage = Record<string, unknown>;

/** Push messages to one LINE user. True when LINE took them. */
export type LinePush = (to: string, messages: LineMessage[]) => Promise<boolean>;

const t = createTranslator({ locale: "th", messages: th, namespace: "appointments.line" });

const BLUE = "#0559c6";
const GREEN = "#04793a";
const INK = "#1d1d1f";
const MUTED = "#5c5d63";
const RULE = "#e6e6e9";

/** What the driver's card says about one Appointment. */
export type CardAppointment = {
  id: string;
  revision: number;
  day: Date;
  half: HalfDay;
  plate: string;
  work: string;
  inviteeName: string | null;
};

export const plateText = (plate: string) => {
  const { prefix, number } = splitPlate(plate);
  return [prefix, number].filter(Boolean).join(" ");
};

/** "วันจันทร์ที่ 8 ธ.ค." */
export const dayText = (day: Date) => t("day", { weekday: formatWeekday(day, "th"), date: formatDayMonth(day, "th") });

export const halfText = (half: HalfDay) => (half === "MORNING" ? t("morning") : t("afternoon"));

/** "วันจันทร์ที่ 8 ธ.ค. ช่วงเช้า" */
export const whenText = (day: Date, half: HalfDay) => t("when", { day: dayText(day), half: halfText(half) });

export const text = (body: string, quickReply?: LineMessage): LineMessage => ({
  type: "text",
  text: body,
  ...(quickReply ? { quickReply } : {}),
});

// ---- small flex pieces, as in the demo
const span = (s: string, o: LineMessage = {}) => ({ type: "text", text: s, wrap: true, color: INK, size: "sm", ...o });
const row = (label: string, value: string) => ({
  type: "box",
  layout: "baseline",
  spacing: "md",
  contents: [span(label, { color: MUTED, flex: 2 }), span(value, { flex: 5 })],
});
const sep = { type: "separator", margin: "lg", color: RULE };
const header = (label: string, color: string) => ({
  type: "box",
  layout: "vertical",
  paddingAll: "16px",
  backgroundColor: color,
  contents: [span(label, { color: "#ffffff", weight: "bold", size: "md" })],
});
const postback = (label: string, data: string, displayText: string, primary = false) => ({
  type: "button",
  style: primary ? "primary" : "secondary",
  height: "sm",
  ...(primary ? { color: GREEN } : {}),
  action: { type: "postback", label, data, displayText },
});
const bubble = (altText: string, contents: LineMessage): LineMessage => ({
  type: "flex",
  altText: altText.slice(0, 400),
  contents,
});

/** What a button on a card sends back: the answer, the Appointment, and which day it was for. */
export const answerData = (action: "ok" | "pick", a: Pick<CardAppointment, "id" | "revision">) =>
  `a=${action}&id=${a.id}&r=${a.revision}`;

/** The invitation. Two answers only: accept, or ask for another day. */
export function invitation(a: CardAppointment): LineMessage {
  const when = whenText(a.day, a.half);
  const plate = plateText(a.plate);
  return bubble(t("inviteAlt", { plate, when }), {
    type: "bubble",
    header: header(t("inviteHeader"), BLUE),
    body: {
      type: "box",
      layout: "vertical",
      spacing: "md",
      contents: [
        span(a.inviteeName ? t("greet", { name: a.inviteeName }) : t("greetNoName"), { color: MUTED }),
        span(when, { size: "xl", weight: "bold" }),
        sep,
        {
          type: "box",
          layout: "vertical",
          spacing: "sm",
          margin: "lg",
          contents: [row(t("plate"), plate), row(t("work"), a.work)],
        },
        span(t("askOk"), { margin: "lg", weight: "bold" }),
      ],
    },
    footer: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      contents: [
        postback(t("ok"), answerData("ok", a), t("ok"), true),
        postback(t("pick"), answerData("pick", a), t("pickText")),
      ],
    },
  });
}

/** The appointment card a driver keeps once they have answered. */
export function ticket(a: CardAppointment, workshopName: string): LineMessage {
  const plate = plateText(a.plate);
  return bubble(t("ticketAlt", { plate, when: whenText(a.day, a.half), workshop: workshopName }), {
    type: "bubble",
    header: header(t("ticketHeader"), GREEN),
    body: {
      type: "box",
      layout: "vertical",
      spacing: "md",
      contents: [
        span(dayText(a.day), { size: "xl", weight: "bold" }),
        span(halfText(a.half), { size: "md", color: GREEN, weight: "bold" }),
        sep,
        {
          type: "box",
          layout: "vertical",
          spacing: "sm",
          margin: "lg",
          contents: [row(t("plate"), plate), row(t("work"), a.work), row(t("place"), workshopName)],
        },
        span(t("ticketHint"), { size: "xs", color: MUTED, margin: "lg" }),
      ],
    },
    footer: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      contents: [postback(t("change"), answerData("pick", a), t("change"))],
    },
  });
}

/** One half-day the driver may ask for instead, as a quick-reply button. */
export type Slot = { day: Date; dayInput: string; half: HalfDay };

/** The half-days to choose from, as quick replies under one message. */
export function pickDay(a: Pick<CardAppointment, "id" | "revision">, slots: Slot[]): LineMessage {
  const items = slots.slice(0, 13).map((slot) => ({
    type: "action",
    action: {
      type: "postback",
      label: `${formatDayShort(slot.day, "th")} ${slot.half === "MORNING" ? t("morningShort") : t("afternoonShort")}`,
      data: `a=move&id=${a.id}&r=${a.revision}&d=${slot.dayInput}&h=${slot.half === "MORNING" ? "am" : "pm"}`,
      displayText: t("pickedText", { when: whenText(slot.day, slot.half) }),
    },
  }));
  return text(t("pickPrompt"), { items });
}

/** The driver's words, for replies that are only a sentence. */
export const lineWords = t;

/**
 * Push messages through LINE's Messaging API, or nothing at all when the
 * channel's token is not set (locally, and until issue 32 connects the
 * Workshop's own account). Never throws: a failed push leaves the
 * invitation to the Clerk's phone.
 */
export function linePusher(accessToken: string | undefined): LinePush {
  const token = accessToken?.trim();
  if (!token) return async () => false;
  return async (to, messages) => {
    try {
      const response = await fetch("https://api.line.me/v2/bot/message/push", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ to, messages }),
      });
      if (!response.ok) console.error(`LINE push failed: ${response.status}`);
      return response.ok;
    } catch {
      console.error("LINE push failed: no answer");
      return false;
    }
  };
}
