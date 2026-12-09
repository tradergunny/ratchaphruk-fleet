import { readFileSync } from "node:fs";
import path from "node:path";
import { prismaUnscoped } from "../lib/db";
import { closeVisit } from "../lib/closing";
import { addDaysInput, parseDateInput, todayInput } from "../lib/dates";
import type { HalfDay } from "../lib/generated/prisma/enums";
import { normalizePlate } from "../lib/normalize";
import { jpegSize } from "../lib/photos";
import { renderRequisitionPdf } from "../lib/requisition-pdf";
import { strokesToPath } from "../lib/signature";
import { forWorkshop } from "../lib/tenant";
import { allocateVisitNumber } from "../lib/visit-number";

// The made-up working week of the demo Workshop (pitch of 2026-12). Every
// person, plate and price is invented (issue 35).
//
// It fills every screen: cars in all four statuses on the status board,
// signed Parts Requisitions over the last week for the Daily Overview and the
// parts Excel, closed Visits with a Repair Bill for the revenue report,
// Appointments today, photos, a Contract Mismatch, a changed price and a car
// flagged to the office.
//
// Everything is dated from the moment the seed runs, in Bangkok time, so
// "today" on the board is the day it was seeded: run it again with
// SEED_RESET=1 on the morning of a demo.
//
// On a fresh seed the status board reads รออะไหล่ 2, รอซ่อม 1, ซ่อมอยู่ 3,
// ซ่อมเสร็จ 2, and ทก 1201 is NOT in the workshop: the demo opens its Visit
// live and follows it through every status (docs/sales/demo-script.md).

/** A moment: how many days ago, and the Bangkok clock time. */
type When = [daysAgo: number, time: string];

type SeedLine = { part: string; quantity: number; typed?: true; given?: number };

type SeedRequisition = {
  lines: SeedLine[];
  /** SIGNED: when it was signed. WAITING: when the Mechanic asked. */
  at: When;
  state: "WAITING" | "SIGNED";
};

type SeedWork = {
  type?: string;
  text?: string;
  mechanic: string;
  note?: string;
  /** A price in baht, for work with no suggested price, or one the Clerk changed. */
  priceBaht?: number;
  /** The Clerk changed the suggested price to `priceBaht`: the office sees it. */
  priceChanged?: true;
  parts?: SeedRequisition;
};

type SeedVisit = {
  plate: string;
  branch: string;
  opened: When;
  symptom: string;
  /** Null: the display was broken. */
  mileageKm: number | null;
  /** A name other than the Contract Holder's: a Contract Mismatch. */
  chargedName?: string;
  work: SeedWork[];
  photos?: string[];
  closed?: When;
};

const OIL = "ถ่ายน้ำมันเครื่องพร้อมกรอง";
const OIL_PARTS: SeedLine[] = [
  { part: "น้ำมันเครื่อง 4 ลิตร (ตัวอย่าง)", quantity: 1 },
  { part: "กรองน้ำมันเครื่อง", quantity: 1 },
];

const VISITS: SeedVisit[] = [
  // ---- the followed car's history, and older Visits for the oil-change list
  {
    plate: "ทก 1201", branch: "สาขา 1", opened: [120, "09:10"], symptom: "เปลี่ยนน้ำมันเครื่องตามระยะ", mileageKm: 152300,
    work: [{ type: OIL, mechanic: "สมชาย ตัวอย่าง", parts: { lines: OIL_PARTS, at: [120, "09:40"], state: "SIGNED" } }],
    closed: [120, "10:30"],
  },
  {
    plate: "ทก 1202", branch: "สาขา 1", opened: [95, "13:20"], symptom: "ตรวจเช็กตามระยะ", mileageKm: 393100,
    work: [{ type: "ตรวจเช็กตามระยะ", mechanic: "วิชัย ตัวอย่าง" }],
    closed: [95, "15:00"],
  },
  {
    plate: "ทก 1201", branch: "สาขา 2", opened: [40, "14:05"], symptom: "ยางรั่ว", mileageKm: 158900,
    work: [{ type: "ปะยาง", mechanic: "ประเสริฐ ตัวอย่าง" }],
    closed: [40, "15:10"],
  },
  {
    plate: "ทก 1202", branch: "สาขา 1", opened: [30, "08:40"], symptom: "ถึงรอบเปลี่ยนน้ำมันเครื่อง", mileageKm: 401200,
    work: [
      {
        type: OIL, mechanic: "สมชาย ตัวอย่าง",
        parts: { lines: [...OIL_PARTS, { part: "กรองอากาศ", quantity: 1 }], at: [30, "09:05"], state: "SIGNED" },
      },
    ],
    closed: [30, "10:00"],
  },

  // ---- the last week: what fills the Daily Overview, the parts Excel and the revenue report
  {
    plate: "ทง 7008", branch: "สาขา 1", opened: [6, "08:15"], symptom: "ท้ายรถยวบ วิ่งแล้วโคลง", mileageKm: 215400,
    work: [
      {
        type: "เปลี่ยนโช้คอัพหลัง", mechanic: "วิชัย ตัวอย่าง",
        parts: { lines: [{ part: "โช้คอัพหลัง", quantity: 2 }], at: [6, "09:00"], state: "SIGNED" },
      },
    ],
    closed: [6, "11:40"],
  },
  {
    // No Contract Holder on record: the Clerk typed a name, which the office sees.
    plate: "ทค 5521", branch: "สาขา 1", opened: [5, "09:30"], symptom: "สตาร์ตไม่ติด", mileageKm: 97300,
    chargedName: "สมพงษ์ ตัวอย่าง",
    work: [
      {
        type: "เปลี่ยนแบตเตอรี่ 12V", mechanic: "สมชาย ตัวอย่าง",
        parts: { lines: [{ part: "แบตเตอรี่ 12V", quantity: 1 }], at: [5, "09:50"], state: "SIGNED" },
      },
    ],
    closed: [5, "10:40"],
  },
  {
    plate: "ทจ 2215", branch: "สาขา 1", opened: [4, "07:50"], symptom: "ถึงรอบเปลี่ยนน้ำมันเครื่อง มีเสียงดังหน้าเครื่อง", mileageKm: 271650,
    work: [
      { type: OIL, mechanic: "สมชาย ตัวอย่าง", parts: { lines: OIL_PARTS, at: [4, "08:15"], state: "SIGNED" } },
      {
        type: "เปลี่ยนสายพานหน้าเครื่อง", mechanic: "สมชาย ตัวอย่าง", priceBaht: 350,
        parts: { lines: [{ part: "สายพานหน้าเครื่อง", quantity: 1 }], at: [4, "09:10"], state: "SIGNED" },
      },
    ],
    closed: [4, "10:20"],
  },
  {
    plate: "ทฉ 4103", branch: "สาขา 2", opened: [4, "10:00"], symptom: "เข้าเกียร์แล้วกระตุก", mileageKm: 330800,
    work: [
      {
        type: "เปลี่ยนน้ำมันเกียร์", mechanic: "ประเสริฐ ตัวอย่าง",
        parts: { lines: [{ part: "น้ำมันเกียร์ 1 ลิตร", quantity: 3 }], at: [4, "10:30"], state: "SIGNED" },
      },
    ],
    closed: [4, "12:00"],
  },
  {
    plate: "1ทค 5520", branch: "สาขา 1", opened: [3, "08:05"], symptom: "ยางหน้าสึก ดอกหมด", mileageKm: 143200,
    work: [
      {
        text: "เปลี่ยนยางหน้า 2 เส้น", mechanic: "วิชัย ตัวอย่าง", priceBaht: 200,
        parts: { lines: [{ part: "ยางรถสันดาป (ตัวอย่าง)", quantity: 2 }], at: [3, "08:30"], state: "SIGNED" },
      },
      { type: "ตั้งศูนย์ถ่วงล้อ", mechanic: "วิชัย ตัวอย่าง" },
    ],
    closed: [3, "10:10"],
  },
  {
    plate: "ทข 3412", branch: "สาขา 1", opened: [3, "13:10"], symptom: "แอร์ไม่เย็น", mileageKm: 188900,
    work: [
      {
        type: "เติมน้ำยาแอร์", mechanic: "วิชัย ตัวอย่าง", priceBaht: 600, priceChanged: true,
        parts: { lines: [{ part: "น้ำยาแอร์ R134a", quantity: 2 }], at: [3, "13:40"], state: "SIGNED" },
      },
    ],
    closed: [3, "14:50"],
  },
  {
    plate: "ทง 7009", branch: "สาขา 2", opened: [2, "09:20"], symptom: "ยางหลังรั่วซึม", mileageKm: 256100,
    work: [{ type: "ปะยาง", mechanic: "ประเสริฐ ตัวอย่าง" }],
    closed: [2, "10:00"],
  },
  {
    plate: "ทฉ 4102", branch: "สาขา 1", opened: [2, "10:15"], symptom: "เบรกหลังมีเสียง ได้กลิ่นแก๊ส", mileageKm: 362700,
    work: [
      {
        type: "เปลี่ยนผ้าเบรกหลัง", mechanic: "สมชาย ตัวอย่าง",
        parts: { lines: [{ part: "ผ้าเบรกหลัง (ชุด)", quantity: 1 }], at: [2, "10:45"], state: "SIGNED" },
      },
      {
        type: "ซ่อมระบบแก๊ส", mechanic: "วิชัย ตัวอย่าง", priceBaht: 500,
        parts: { lines: [{ part: "วาล์วแก๊ส LPG", quantity: 1 }], at: [2, "11:20"], state: "SIGNED" },
      },
    ],
    closed: [2, "14:00"],
  },
  {
    plate: "ทจ 2216", branch: "สาขา 1", opened: [1, "08:30"], symptom: "พวงมาลัยสั่น มีเสียงดังช่วงล่าง", mileageKm: 204300,
    work: [
      {
        type: "เปลี่ยนลูกหมากปีกนกล่าง", mechanic: "วิชัย ตัวอย่าง", priceBaht: 450,
        parts: {
          lines: [{ part: "ลูกหมากปีกนกล่าง", quantity: 2 }, { part: "บูชปีกนก", quantity: 2 }],
          at: [1, "09:10"], state: "SIGNED",
        },
      },
      { type: "ตั้งศูนย์ถ่วงล้อ", mechanic: "วิชัย ตัวอย่าง" },
    ],
    closed: [1, "12:30"],
  },
  {
    plate: "ทก 1202", branch: "สาขา 1", opened: [1, "14:20"], symptom: "ที่ปัดน้ำฝนปัดไม่สะอาด ไฟหน้าซ้ายดับ", mileageKm: 404950,
    work: [
      {
        text: "เปลี่ยนใบปัดน้ำฝนและหลอดไฟหน้า", mechanic: "สมชาย ตัวอย่าง", priceBaht: 100,
        parts: {
          // Asked for two bulbs; the parts room handed over one.
          lines: [{ part: "ใบปัดน้ำฝน (คู่)", quantity: 1 }, { part: "หลอดไฟหน้า H4", quantity: 2, given: 1 }],
          at: [1, "14:40"], state: "SIGNED",
        },
      },
    ],
    closed: [1, "15:15"],
  },

  // ---- today: ซ่อมเสร็จ 2
  {
    plate: "ทฌ 8120", branch: "สาขา 1", opened: [1, "16:10"], symptom: "หน้ารถกระแทกแรงเวลาตกหลุม", mileageKm: 176500,
    work: [
      {
        type: "เปลี่ยนโช้คอัพหน้า", mechanic: "สมชาย ตัวอย่าง",
        parts: { lines: [{ part: "โช้คอัพหน้า", quantity: 2 }], at: [0, "07:20"], state: "SIGNED" },
      },
    ],
    closed: [0, "08:05"],
  },
  {
    plate: "ทช 6301", branch: "สาขา 1", opened: [0, "06:40"], symptom: "ถึงรอบเปลี่ยนน้ำมันเครื่อง", mileageKm: 119800,
    work: [{ type: OIL, mechanic: "วิชัย ตัวอย่าง", parts: { lines: OIL_PARTS, at: [0, "07:00"], state: "SIGNED" } }],
    closed: [0, "07:45"],
  },

  // ---- in the workshop now: รออะไหล่ 2, รอซ่อม 1, ซ่อมอยู่ 3
  {
    plate: "ทข 3410", branch: "สาขา 1", opened: [2, "15:30"], symptom: "รถโคลง โช้คหน้ารั่ว", mileageKm: 288430,
    work: [
      {
        type: "เปลี่ยนโช้คอัพหน้า", mechanic: "สมชาย ตัวอย่าง", note: "โช้คหน้าซ้ายน้ำมันรั่ว",
        parts: {
          lines: [{ part: "โช้คอัพหน้า", quantity: 2 }, { part: "ยางกันฝุ่นโช้ค", quantity: 2, typed: true }],
          at: [0, "07:50"], state: "WAITING",
        },
      },
      { text: "ขันน็อตล้อหน้าซ้าย", mechanic: "วิชัย ตัวอย่าง" },
    ],
    photos: ["shock-absorber.jpg"],
  },
  {
    plate: "ทข 3411", branch: "สาขา 2", opened: [1, "09:00"], symptom: "แอร์ไม่เย็น", mileageKm: null,
    work: [
      {
        type: "เปลี่ยนคอมเพรสเซอร์แอร์", mechanic: "ประเสริฐ ตัวอย่าง",
        parts: {
          lines: [{ part: "คอมเพรสเซอร์แอร์", quantity: 1, typed: true }, { part: "น้ำยาแอร์ R134a", quantity: 1 }],
          at: [1, "09:40"], state: "WAITING",
        },
      },
    ],
  },
  {
    plate: "ทญ 9044", branch: "สาขา 1", opened: [1, "10:20"], symptom: "ประตูหลังซ้ายบุบ โดนเฉี่ยว", mileageKm: 301200,
    work: [{ type: "เคาะพ่นสีบานประตู", mechanic: "วิชัย ตัวอย่าง", note: "รอสีแห้ง" }],
    photos: ["door-dent.jpg"],
  },
  {
    plate: "ทช 6302", branch: "สาขา 1", opened: [0, "07:05"], symptom: "เครื่องสั่นตอนจอดติดไฟแดง", mileageKm: 247900,
    work: [
      {
        type: "เปลี่ยนยางแท่นเครื่อง", mechanic: "สมชาย ตัวอย่าง",
        parts: { lines: [{ part: "ยางแท่นเครื่อง", quantity: 1 }], at: [0, "07:35"], state: "SIGNED" },
      },
    ],
  },
  {
    plate: "ทง 7009", branch: "สาขา 2", opened: [0, "07:15"], symptom: "ความร้อนขึ้น น้ำหม้อน้ำรั่ว", mileageKm: 256240,
    work: [
      {
        type: "เปลี่ยนหม้อน้ำ", mechanic: "ประเสริฐ ตัวอย่าง",
        parts: { lines: [{ part: "หม้อน้ำ", quantity: 1 }], at: [0, "07:50"], state: "SIGNED" },
      },
    ],
  },
  { plate: "1ทค 5522", branch: "สาขา 1", opened: [0, "08:10"], symptom: "แอร์ไม่เย็น มีกลิ่นอับ", mileageKm: 88400, work: [] },
];

/** Signed requisitions "for the workshop", with no car. */
const WORKSHOP_REQUISITIONS: { branch: string; mechanic: string; at: When; lines: SeedLine[] }[] = [
  {
    branch: "สาขา 1", mechanic: "สมชาย ตัวอย่าง", at: [5, "15:30"],
    lines: [{ part: "สเปรย์หล่อลื่น", quantity: 2, typed: true }],
  },
  {
    branch: "สาขา 1", mechanic: "วิชัย ตัวอย่าง", at: [2, "16:00"],
    lines: [{ part: "ผ้าเช็ดมือ", quantity: 5, typed: true }, { part: "น็อตล้อ", quantity: 10 }],
  },
];

type SeedAppointment = {
  plate: string;
  branch: string;
  /** Days from today: 0 today, 1 tomorrow, -1 yesterday. */
  inDays: number;
  half: HalfDay;
  work: string;
  problem?: string;
  confirmed?: true;
  /** It arrived: the Visit this car opened today. */
  arrived?: true;
  bookedBy: string;
};

const APPOINTMENTS: SeedAppointment[] = [
  { plate: "ทช 6301", branch: "สาขา 1", inDays: 0, half: "MORNING", work: OIL, confirmed: true, arrived: true, bookedBy: "กานดา ตัวอย่าง" },
  { plate: "ทง 7008", branch: "สาขา 1", inDays: 0, half: "AFTERNOON", work: "ตรวจเช็กตามระยะ", problem: "เช็กช่วงล่างหลังเปลี่ยนโช้ค", confirmed: true, bookedBy: "กานดา ตัวอย่าง" },
  { plate: "ทจ 2216", branch: "สาขา 1", inDays: 0, half: "AFTERNOON", work: "ตั้งศูนย์ถ่วงล้อ", problem: "พวงมาลัยยังสั่นเล็กน้อย", bookedBy: "นิภา ตัวอย่าง" },
  { plate: "ทฉ 4103", branch: "สาขา 2", inDays: 0, half: "AFTERNOON", work: "ตรวจเช็กตามระยะ", confirmed: true, bookedBy: "อรุณี ตัวอย่าง" },
  { plate: "ทก 1202", branch: "สาขา 1", inDays: 1, half: "MORNING", work: "เปลี่ยนผ้าเบรกหน้า", problem: "เบรกจม ต้องเหยียบลึก", confirmed: true, bookedBy: "กานดา ตัวอย่าง" },
  { plate: "ทฉ 4102", branch: "สาขา 1", inDays: 2, half: "MORNING", work: OIL, bookedBy: "กานดา ตัวอย่าง" },
  // Its half-day passed without the car: missed, still on the list to phone.
  { plate: "ทจ 2215", branch: "สาขา 1", inDays: -1, half: "AFTERNOON", work: "ตรวจเช็กตามระยะ", problem: "เสียงดังหน้าเครื่องยังไม่หาย", bookedBy: "กานดา ตัวอย่าง" },
];

/** A car its driver seems to have left (issue 33). */
const ABANDONED = {
  plate: "ทญ 9045",
  flaggedBy: "นิภา ตัวอย่าง",
  at: [1, "10:00"] as When,
  note: "จอดทิ้งไว้หน้าอู่ตั้งแต่วันจันทร์ โทรหาคนขับไม่ติด",
};

/** Made-up, until the workshop says its own (issue 31). */
const OIL_CHANGE_INTERVAL_KM = 10_000;

// ------------------------------------------------------------------ time

const MINUTE = 60_000;
/** The latest clock time the story gives to anything today, in minutes after midnight. */
const TODAY_PLAN_END = 8 * 60 + 30;

/**
 * Bangkok moments counted back from when the seed runs. Seeded before 08:30,
 * today's moments are squeezed into the part of the day already gone, in the
 * same order, so nothing is dated in the future and "today" stays today.
 */
function clock(now: Date) {
  const today = todayInput(now);
  const dayStart = new Date(`${today}T00:00:00+07:00`).getTime();
  const gone = Math.max(now.getTime() - dayStart - MINUTE, 0);
  const squeeze = Math.min(gone / (TODAY_PLAN_END * MINUTE), 1);
  const isToday = (at: Date) => at.getTime() >= dayStart;
  return {
    today,
    at([daysAgo, time]: When): Date {
      const planned = new Date(`${addDaysInput(today, -daysAgo)}T${time}:00+07:00`);
      return daysAgo === 0 ? new Date(dayStart + (planned.getTime() - dayStart) * squeeze) : planned;
    },
    /** `minutes` after (or before) a moment, squeezed the same way when it is today. */
    shift(at: Date, minutes: number): Date {
      return new Date(at.getTime() + minutes * MINUTE * (isToday(at) ? squeeze : 1));
    },
  };
}

/** A made-up finger signature: a wavy line, a little different for each person. */
function scribble(seed: number): string {
  const stroke = Array.from({ length: 26 }, (_, i) => {
    const swing = (i % 2 ? 48 : 22) * Math.sin(i * 0.85 + seed);
    return [70 + i * 18, 100 + swing] as const;
  });
  return strokesToPath([stroke, [[430, 150], [520, 138], [560, 150]]]);
}

// ----------------------------------------------------------------- story

/** The made-up working week, made once: skipped while the Workshop has any Visit. */
export async function seedStory(workshopId: string, now = new Date()) {
  const db = forWorkshop(workshopId);
  if ((await db.visit.count()) > 0) {
    console.log("exists: Visits (the story is made once; SEED_RESET=1 wipes the demo and makes it again)");
    return;
  }
  const time = clock(now);

  const workshop = await db.workshop.findFirstOrThrow({ select: { name: true } });
  const branches = new Map((await db.branch.findMany()).map((branch) => [branch.name, branch]));
  const staff = new Map((await db.staff.findMany()).map((person) => [person.name, person]));
  const person = (name: string) => {
    const found = staff.get(name);
    if (!found) throw new Error(`seed: no staff called ${name}`);
    return found;
  };
  const inBranch = (branchId: string, role: "CLERK" | "STOREKEEPER") => {
    const found = [...staff.values()].find((s) => s.branchId === branchId && s.role === role);
    if (!found) throw new Error(`seed: no ${role} at that Branch`);
    return found;
  };
  const parts = new Map((await db.part.findMany({ select: { id: true, name: true } })).map((part) => [part.name, part]));
  const types = new Map(
    (await db.repairType.findMany({ select: { id: true, name: true, payer: true, suggestedPriceSatang: true } })).map(
      (type) => [type.name, type],
    ),
  );
  const carOf = async (plate: string) =>
    db.car.findUniqueOrThrow({
      where: { workshopId_plate: { workshopId, plate: normalizePlate(plate) } },
      select: {
        id: true,
        plate: true,
        contractPeriods: { where: { endsOn: null }, select: { driver: { select: { id: true, name: true } } } },
      },
    });

  /** One requisition, written as the app leaves it at each step (lib/handover.ts). */
  async function requisition(spec: {
    branchId: string;
    mechanic: string;
    lines: SeedLine[];
    at: Date;
    state: "WAITING" | "SIGNED";
    car?: { visitId: string; workItemId: string; plate: string; visitNumber: number; workTitle: string };
  }) {
    const mechanic = person(spec.mechanic);
    const lines = spec.lines.map((line, position) => {
      const part = line.typed ? null : parts.get(line.part);
      if (!line.typed && !part) throw new Error(`seed: no part called ${line.part}`);
      return { position, partId: part?.id ?? null, name: line.part, quantity: line.quantity, given: line.given ?? line.quantity };
    });
    const signed = spec.state === "SIGNED";
    const createdAt = signed ? time.shift(spec.at, -14) : spec.at;
    const made = await db.partsRequisition.create({
      data: {
        workshopId,
        branchId: spec.branchId,
        visitId: spec.car?.visitId ?? null,
        workItemId: spec.car?.workItemId ?? null,
        requestedByStaffId: mechanic.id,
        requestedByName: mechanic.name,
        createdAt,
      },
      select: { id: true },
    });
    for (const { given, ...line } of lines) {
      await db.requisitionLine.create({
        data: {
          workshopId,
          branchId: spec.branchId,
          requisitionId: made.id,
          ...line,
          createdAt,
          ...(signed ? { givenPartId: line.partId, givenName: line.name, givenQuantity: given } : {}),
        },
      });
    }
    if (!signed) return;

    const keeper = inBranch(spec.branchId, "STOREKEEPER");
    const handedOverAt = time.shift(spec.at, -3);
    await db.partsRequisition.update({
      where: { id: made.id },
      data: { status: "HANDED_OVER", handedOverByStaffId: keeper.id, handedOverByName: keeper.name, handedOverAt },
    });
    const signature = scribble(mechanic.name.length + mechanic.name.charCodeAt(0));
    const pdf = await renderRequisitionPdf({
      workshopName: workshop.name,
      branchName: [...branches.values()].find((branch) => branch.id === spec.branchId)!.name,
      plate: spec.car?.plate ?? null,
      visitNumber: spec.car?.visitNumber ?? null,
      workTitle: spec.car?.workTitle ?? null,
      requestedByName: mechanic.name,
      createdAt,
      lines: lines.map((line) => ({ name: line.name, quantity: line.quantity, givenName: line.name, givenQuantity: line.given })),
      handedOverByName: keeper.name,
      handedOverAt,
      receivedByName: mechanic.name,
      signedAt: spec.at,
      signature,
    });
    // The last write the row accepts: signed, it is frozen (see the migration's trigger).
    await db.partsRequisition.update({
      where: { id: made.id },
      data: {
        status: "SIGNED",
        receivedByStaffId: mechanic.id,
        receivedByName: mechanic.name,
        signedAt: spec.at,
        signature,
        pdf: Buffer.from(pdf),
      },
    });
  }

  // Oldest first, so Visit numbers rise with time.
  const visits = VISITS.map((spec) => ({ spec, openedAt: time.at(spec.opened) })).sort(
    (x, y) => x.openedAt.getTime() - y.openedAt.getTime(),
  );
  const openedToday = new Map<string, string>();
  for (const { spec, openedAt } of visits) {
    const car = await carOf(spec.plate);
    const branch = branches.get(spec.branch)!;
    const clerk = inBranch(branch.id, "CLERK");
    const holder = car.contractPeriods[0]?.driver;
    if (!holder && !spec.chargedName) throw new Error(`seed: ${spec.plate} has nobody to charge`);
    const mismatch = spec.chargedName != null && spec.chargedName !== holder?.name;

    const visit = await db.$transaction(async (tx) => {
      const number = await allocateVisitNumber(tx, workshopId);
      const made = await tx.visit.create({
        data: {
          workshopId,
          branchId: branch.id,
          carId: car.id,
          number,
          openedAt,
          createdAt: openedAt,
          openedByStaffId: clerk.id,
          openedByName: clerk.name,
          mileageKm: spec.mileageKm,
          mileageMissingReason: spec.mileageKm == null ? "DISPLAY_BROKEN" : null,
          symptom: spec.symptom,
          chargedDriverId: mismatch ? null : holder!.id,
          chargedName: spec.chargedName ?? holder!.name,
        },
        select: { id: true, number: true },
      });
      if (mismatch) {
        await tx.contractMismatch.create({
          data: {
            workshopId,
            branchId: branch.id,
            visitId: made.id,
            carId: car.id,
            recordedDriverId: holder?.id ?? null,
            recordedName: holder?.name ?? null,
            chargedName: spec.chargedName!,
            createdAt: openedAt,
          },
        });
      }
      return made;
    });
    if (spec.opened[0] === 0) openedToday.set(spec.plate, visit.id);

    for (const file of spec.photos ?? []) {
      const image = readFileSync(path.join(process.cwd(), "prisma", "seed-photos", file));
      const size = jpegSize(image);
      if (!size) throw new Error(`seed: ${file} is not a JPEG`);
      const mechanic = person(spec.work[0]!.mechanic);
      await db.visitPhoto.create({
        data: {
          workshopId,
          branchId: branch.id,
          visitId: visit.id,
          addedByStaffId: mechanic.id,
          addedByName: mechanic.name,
          image: new Uint8Array(image),
          ...size,
          createdAt: time.shift(openedAt, 20),
        },
      });
    }

    for (const [index, work] of spec.work.entries()) {
      const type = work.type ? types.get(work.type) : null;
      if (work.type && !type) throw new Error(`seed: no Repair Type called ${work.type}`);
      const mechanic = person(work.mechanic);
      const title = type?.name ?? work.text!;
      const suggested = (type?.suggestedPriceSatang as number | null | undefined) ?? null;
      const recordedAt = time.shift(openedAt, 12 + index * 4);
      const changed = work.priceChanged && suggested != null;
      const item = await db.workItem.create({
        data: {
          workshopId,
          branchId: branch.id,
          visitId: visit.id,
          repairTypeId: type?.id ?? null,
          title,
          note: work.note ?? null,
          payer: type?.payer ?? "CONTRACT_HOLDER",
          addedByStaffId: mechanic.id,
          addedByName: mechanic.name,
          createdAt: recordedAt,
          ...(work.priceBaht != null ? { priceSatang: work.priceBaht * 100 } : {}),
          ...(changed
            ? {
                priceChangedByStaffId: clerk.id,
                priceChangedByName: clerk.name,
                priceChangedFromSatang: suggested,
                priceChangedAt: spec.closed ? time.shift(time.at(spec.closed), -5) : recordedAt,
              }
            : {}),
        },
        select: { id: true },
      });
      if (work.parts) {
        await requisition({
          branchId: branch.id,
          mechanic: work.mechanic,
          lines: work.parts.lines,
          at: time.at(work.parts.at),
          state: work.parts.state,
          car: { visitId: visit.id, workItemId: item.id, plate: car.plate, visitNumber: visit.number, workTitle: title },
        });
      }
    }

    if (spec.closed) {
      // The app's own closing, so the bill is fixed exactly as the Clerk's
      // screen fixes it; then the day it was closed is set back.
      const closed = await closeVisit(
        { workshopId, branchId: branch.id, role: "CLERK", staffId: clerk.id, name: clerk.name },
        visit.id,
      );
      if (!closed.ok) throw new Error(`seed: closing ${spec.plate} failed: ${closed.error}`);
      await db.visit.update({ where: { id: visit.id }, data: { closedAt: time.at(spec.closed) } });
    }
    console.log(`created: Visit V-${visit.number} of ${spec.plate}${spec.closed ? "" : " (in the workshop)"}`);
  }

  for (const spec of WORKSHOP_REQUISITIONS) {
    await requisition({
      branchId: branches.get(spec.branch)!.id,
      mechanic: spec.mechanic,
      lines: spec.lines,
      at: time.at(spec.at),
      state: "SIGNED",
    });
  }
  console.log(`created: ${WORKSHOP_REQUISITIONS.length} requisitions for the workshop`);

  for (const spec of APPOINTMENTS) {
    const car = await carOf(spec.plate);
    const branch = branches.get(spec.branch)!;
    const booker = person(spec.bookedBy);
    const holder = car.contractPeriods[0]?.driver;
    const type = types.get(spec.work);
    const invitedAt = time.at([Math.max(2 - spec.inDays, 1), "11:15"]);
    const visitId = spec.arrived ? openedToday.get(spec.plate) : null;
    if (spec.arrived && !visitId) throw new Error(`seed: ${spec.plate} has no Visit today to arrive with`);
    await db.appointment.create({
      data: {
        workshopId,
        branchId: branch.id,
        carId: car.id,
        day: parseDateInput(addDaysInput(time.today, spec.inDays))!,
        half: spec.half,
        work: spec.work,
        repairTypeId: type?.id ?? null,
        problem: spec.problem ?? null,
        inviteeDriverId: holder?.id ?? null,
        inviteeName: holder?.name ?? null,
        // No LINE on the demo (issue 32): the Clerk phones.
        invitedVia: "PHONE",
        invitedAt,
        ...(spec.confirmed
          ? {
              status: "CONFIRMED" as const,
              answeredAt: time.shift(invitedAt, 25),
              answeredVia: "PHONE" as const,
              answerRecordedByName: booker.name,
            }
          : {}),
        visitId: visitId ?? null,
        createdByStaffId: booker.id,
        createdByName: booker.name,
        createdAt: invitedAt,
      },
    });
  }
  console.log(`created: ${APPOINTMENTS.length} Appointments`);

  const abandoned = await carOf(ABANDONED.plate);
  const flagger = person(ABANDONED.flaggedBy);
  await db.abandonedCarFlag.create({
    data: {
      workshopId,
      carId: abandoned.id,
      note: ABANDONED.note,
      flaggedByStaffId: flagger.id,
      flaggedByName: flagger.name,
      createdAt: time.at(ABANDONED.at),
    },
  });
  console.log(`created: ${ABANDONED.plate} flagged to the office`);

  await db.workshop.updateMany({
    where: { oilChangeIntervalKm: null },
    data: { oilChangeIntervalKm: OIL_CHANGE_INTERVAL_KM },
  });
}

// ----------------------------------------------------------------- reset

/**
 * Wipe the demo Workshop's cars, people outside the staff, parts and
 * everything recorded on them, so the seed makes them again dated from now.
 * Branches, staff, logins, paired Tablets and the Repair Type list stay: a
 * browser set up as a Tablet keeps working after it.
 *
 * Signed requisitions, photos of closed Visits and stock entries refuse
 * deletion; removing a whole Workshop's data on purpose is the one way past
 * that (fleet.purging_workshop, see the migrations). The caller has already
 * checked this database holds only made-up data.
 */
export async function wipeDemo(workshopId: string) {
  await prismaUnscoped.$transaction([
    prismaUnscoped.$executeRaw`SELECT set_config('fleet.purging_workshop', ${workshopId}, true)`,
    prismaUnscoped.partCharge.deleteMany({ where: { workshopId } }),
    prismaUnscoped.visitPhoto.deleteMany({ where: { workshopId } }),
    prismaUnscoped.requisitionLine.deleteMany({ where: { workshopId } }),
    prismaUnscoped.partsRequisition.deleteMany({ where: { workshopId } }),
    prismaUnscoped.stockEntry.deleteMany({ where: { workshopId } }),
  ]);
  // One after another: the local dev database mixes up simultaneous queries.
  await prismaUnscoped.visitReopening.deleteMany({ where: { workshopId } });
  await prismaUnscoped.appointmentRequest.deleteMany({ where: { workshopId } });
  await prismaUnscoped.appointment.deleteMany({ where: { workshopId } });
  await prismaUnscoped.part.deleteMany({ where: { workshopId } });
  await prismaUnscoped.workItem.deleteMany({ where: { workshopId } });
  await prismaUnscoped.contractMismatch.deleteMany({ where: { workshopId } });
  await prismaUnscoped.visit.deleteMany({ where: { workshopId } });
  await prismaUnscoped.lineLink.deleteMany({ where: { workshopId } });
  await prismaUnscoped.abandonedCarFlag.deleteMany({ where: { workshopId } });
  await prismaUnscoped.regularDriver.deleteMany({ where: { workshopId } });
  await prismaUnscoped.contractPeriod.deleteMany({ where: { workshopId } });
  await prismaUnscoped.car.deleteMany({ where: { workshopId } });
  await prismaUnscoped.driver.deleteMany({ where: { workshopId } });
  await prismaUnscoped.cooperative.deleteMany({ where: { workshopId } });
  await prismaUnscoped.workshop.update({
    where: { id: workshopId },
    data: { visitSeq: 1000, oilChangeIntervalKm: null },
  });
  console.log("wiped: the demo Workshop's cars, parts and records");
}
