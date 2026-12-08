import bcrypt from "bcryptjs";
import { prismaUnscoped } from "../lib/db";
import type { StaffRole } from "../lib/generated/prisma/enums";
import { parseDateInput, todayInput } from "../lib/dates";
import { normalizePhone, normalizePlate } from "../lib/normalize";
import { forWorkshop } from "../lib/tenant";
import { allocateVisitNumber } from "../lib/visit-number";
import { DRAFT_OIL_CHANGE, DRAFT_REPAIR_TYPES, DRAFT_SUGGESTED_PRICES_BAHT } from "./repair-types";

// Made-up data only. No real person's name, phone or LINE contact goes in
// before the workshop signs the data permission (decision 21, issue 35), so
// every name here is invented and says so.
//
// One Workshop with two Branches and someone in every role, so each way of
// signing in can be tried on a fresh clone, and made-up cars with their
// Cooperatives, Contract Holders and regular Drivers (issue 13), a few
// Visits (issue 14), and the drafted Repair Type list with some work on the
// open Visits (issue 15), a made-up Parts List (issue 16), and two waiting
// Parts Requisitions (issue 17). Idempotent: safe to re-run. The rest is seeded by
// the issues that add it.

const WORKSHOP_NAME = "อู่ตัวอย่าง";

type SeedStaff = {
  name: string;
  role: StaffRole;
  /** Null for the Manager, who belongs to no Branch. */
  branch: string | null;
  /** Managers, Clerks and Sales sign in with this. */
  email?: string;
};

const BRANCHES = ["สาขา 1", "สาขา 2"];

const STAFF: SeedStaff[] = [
  { name: "สมศรี ตัวอย่าง", role: "MANAGER", branch: null, email: "manager@demo.test" },
  { name: "นิภา ตัวอย่าง", role: "CLERK", branch: "สาขา 1", email: "clerk@demo.test" },
  { name: "กานดา ตัวอย่าง", role: "SALES", branch: "สาขา 1", email: "sales@demo.test" },
  { name: "สมชาย ตัวอย่าง", role: "MECHANIC", branch: "สาขา 1" },
  { name: "วิชัย ตัวอย่าง", role: "MECHANIC", branch: "สาขา 1" },
  { name: "วิไล ตัวอย่าง", role: "STOREKEEPER", branch: "สาขา 1" },
  { name: "อรุณี ตัวอย่าง", role: "CLERK", branch: "สาขา 2", email: "clerk2@demo.test" },
  { name: "ประเสริฐ ตัวอย่าง", role: "MECHANIC", branch: "สาขา 2" },
  { name: "มาลี ตัวอย่าง", role: "STOREKEEPER", branch: "สาขา 2" },
];

// Invented Cooperatives: more than two, each an organisation (decision 31).
const COOPERATIVES = ["สหกรณ์แท็กซี่ทองสุข (ตัวอย่าง)", "สหกรณ์แท็กซี่ฟ้าใส (ตัวอย่าง)", "สหกรณ์เดินรถรุ่งเรือง (ตัวอย่าง)"];

// Invented Drivers. Phones start 000, which no Thai line does, and LINE IDs
// say they are examples, so none of them can reach a real person.
const DRIVERS: { name: string; phone?: string; line?: string }[] = [
  { name: "บุญมี ตัวอย่าง", phone: "000-000-0101", line: "example-boonmee" },
  { name: "ประทีป ตัวอย่าง", phone: "000-000-0102" },
  { name: "สายใจ ตัวอย่าง", line: "example-saijai" },
  { name: "ทองดี ตัวอย่าง", phone: "000-000-0104" },
  { name: "มานพ ตัวอย่าง" },
  { name: "จันทร์เพ็ญ ตัวอย่าง", phone: "000-000-0106", line: "example-janpen" },
  // Shares a phone with ทองดี: a phone is not an identity.
  { name: "ชูชาติ ตัวอย่าง", phone: "000-000-0104" },
  { name: "เสาวนีย์ ตัวอย่าง", phone: "000-000-0108" },
];

type SeedCar = {
  plate: string;
  province: string | null;
  cooperative: number;
  /** Contract Holders over time, oldest first: [driver name, first day]. */
  holders: [string, string][];
  regulars?: string[];
};

const CARS: SeedCar[] = [
  { plate: "ทก 1201", province: "กรุงเทพมหานคร", cooperative: 0, holders: [["บุญมี ตัวอย่าง", "2025-06-01"]], regulars: ["มานพ ตัวอย่าง"] },
  // Its Contract Holder changed: the old period is kept.
  { plate: "ทก 1202", province: "กรุงเทพมหานคร", cooperative: 0, holders: [["ประทีป ตัวอย่าง", "2024-03-15"], ["สายใจ ตัวอย่าง", "2026-08-01"]] },
  { plate: "ทข 3410", province: "กรุงเทพมหานคร", cooperative: 1, holders: [["ทองดี ตัวอย่าง", "2026-01-10"]], regulars: ["ชูชาติ ตัวอย่าง", "เสาวนีย์ ตัวอย่าง"] },
  { plate: "ทข 3411", province: "นนทบุรี", cooperative: 1, holders: [["จันทร์เพ็ญ ตัวอย่าง", "2025-11-20"]] },
  { plate: "1ทค 5520", province: "กรุงเทพมหานคร", cooperative: 2, holders: [["มานพ ตัวอย่าง", "2026-04-02"]] },
  // No Contract Holder at the moment.
  { plate: "ทค 5521", province: "ปทุมธานี", cooperative: 2, holders: [] },
  { plate: "ทง 7008", province: null, cooperative: 0, holders: [["เสาวนีย์ ตัวอย่าง", "2025-09-09"]] },
];

/**
 * What every seeded login and PIN gets on a local database, and on the hosted
 * demo address (DEMO_DATA=1), where everyone is invented.
 */
const DEMO_PASSWORD = "demo1234";
const DEMO_PIN = "1234";

function isLocalDatabase(): boolean {
  try {
    const host = new URL(process.env.DATABASE_URL ?? "").hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  } catch {
    return false;
  }
}

/**
 * The well-known demo password and PIN are used on a local database and on a
 * hosted one marked DEMO_DATA=1: the demo address, whose data is all made up.
 * There, seeding also RESETS them for the seeded people who already exist, so
 * the logins in the README always work.
 *
 * Any other hosted database holds real data: anyone who reads this file could
 * sign in with the demo password, so it is refused. Set SEED_PASSWORD and
 * SEED_PIN there. Stating either one, anywhere, also RESETS it for the seeded
 * people who already exist.
 */
function seedSecrets() {
  const password = process.env.SEED_PASSWORD;
  const pin = process.env.SEED_PIN;
  if (password && password.length < 10) {
    throw new Error("SEED_PASSWORD must be at least 10 characters");
  }
  if (pin && !/^\d{4}$/.test(pin)) throw new Error("SEED_PIN must be 4 digits");
  const local = isLocalDatabase();
  const hostedDemo = !local && process.env.DEMO_DATA === "1";
  if (!local && !hostedDemo && (!password || !pin)) {
    throw new Error(
      "Refusing to seed a hosted database with the demo password or PIN. Set SEED_PASSWORD and SEED_PIN, or DEMO_DATA=1 if every record on it is made up, and run again.",
    );
  }
  return {
    password: password ?? DEMO_PASSWORD,
    pin: pin ?? DEMO_PIN,
    resetPassword: !!password || hostedDemo,
    resetPin: !!pin || hostedDemo,
  };
}

async function main() {
  const secrets = seedSecrets();

  const workshop =
    (await prismaUnscoped.workshop.findFirst({ where: { name: WORKSHOP_NAME } })) ??
    (await prismaUnscoped.workshop.create({ data: { name: WORKSHOP_NAME } }));
  console.log(`workshop: ${workshop.name} (${workshop.id})`);

  const branchIds = new Map<string, string>();
  for (const name of BRANCHES) {
    const branch = await prismaUnscoped.branch.upsert({
      where: { workshopId_name: { workshopId: workshop.id, name } },
      update: {},
      create: { workshopId: workshop.id, name },
    });
    branchIds.set(name, branch.id);
    console.log(`branch: ${name}`);
  }

  for (const spec of STAFF) {
    const branchId = spec.branch ? branchIds.get(spec.branch)! : null;
    const usesPin = !spec.email;

    // People are matched by login email, or by name for those with a PIN.
    const existing = spec.email
      ? (await prismaUnscoped.user.findUnique({ where: { email: spec.email }, select: { staff: true } }))
          ?.staff
      : await prismaUnscoped.staff.findFirst({
          where: { workshopId: workshop.id, name: spec.name, role: spec.role },
        });

    if (existing) {
      if (usesPin && (secrets.resetPin || !existing.pinHash)) {
        await prismaUnscoped.staff.update({
          where: { id: existing.id },
          data: {
            pinHash: await bcrypt.hash(secrets.pin, 10),
            pinSetAt: new Date(),
            pinFailedCount: 0,
            pinLockedUntil: null,
          },
        });
        console.log(`exists, PIN set: ${spec.name} (${spec.role})`);
      } else if (!usesPin && secrets.resetPassword) {
        await prismaUnscoped.user.update({
          where: { staffId: existing.id },
          data: { passwordHash: await bcrypt.hash(secrets.password, 10) },
        });
        console.log(`exists, password reset: ${spec.email}`);
      } else {
        console.log(`exists: ${spec.email ?? spec.name} (${spec.role})`);
      }
      continue;
    }

    const staff = await prismaUnscoped.staff.create({
      data: {
        workshopId: workshop.id,
        branchId,
        name: spec.name,
        role: spec.role,
        ...(usesPin
          ? { pinHash: await bcrypt.hash(secrets.pin, 10), pinSetAt: new Date() }
          : {}),
      },
    });
    if (spec.email) {
      await prismaUnscoped.user.create({
        data: {
          workshopId: workshop.id,
          staffId: staff.id,
          email: spec.email,
          passwordHash: await bcrypt.hash(secrets.password, 10),
        },
      });
    }
    console.log(`created: ${spec.email ?? spec.name} (${spec.role}, ${spec.branch ?? "all Branches"})`);
  }

  await seedCars(workshop.id);
  await seedVisits(workshop.id);
  await seedRepairTypes(workshop.id);
  await seedWork(workshop.id);
  await seedParts(workshop.id);
  await seedRequisitions(workshop.id);
}

/** Two made-up requisitions waiting in สาขา 1's parts room, made once. */
async function seedRequisitions(workshopId: string) {
  const db = forWorkshop(workshopId);
  if ((await db.partsRequisition.count()) > 0) {
    console.log("exists: requisitions");
    return;
  }
  const mechanic = await db.staff.findFirstOrThrow({ where: { name: "สมชาย ตัวอย่าง" } });
  const work = await db.workItem.findFirst({
    where: { title: "เปลี่ยนผ้าเบรกหน้า", visit: { closedAt: null } },
    select: { id: true, visitId: true, branchId: true },
  });
  const pads = await db.part.findFirstOrThrow({ where: { name: "ผ้าเบรกหน้า (ชุด)" }, select: { id: true, name: true } });
  const requisitions = [
    {
      work,
      lines: [
        { partId: pads.id, name: pads.name, quantity: 1 },
        { partId: null, name: "สปริงคลิปผ้าเบรก", quantity: 2 },
      ],
    },
    { work: null, lines: [{ partId: null, name: "ผ้าเช็ดมือ", quantity: 5 }] },
  ];
  for (const spec of requisitions) {
    const branchId = spec.work?.branchId ?? mechanic.branchId!;
    await db.$transaction(async (tx) => {
      const requisition = await tx.partsRequisition.create({
        data: {
          workshopId,
          branchId,
          visitId: spec.work?.visitId ?? null,
          workItemId: spec.work?.id ?? null,
          requestedByStaffId: mechanic.id,
          requestedByName: mechanic.name,
        },
      });
      for (const [position, line] of spec.lines.entries()) {
        await tx.requisitionLine.create({
          data: { workshopId, branchId, requisitionId: requisition.id, position, ...line },
        });
      }
    });
  }
  console.log("created: 2 requisitions");
}

// A made-up Parts List: invented names and prices, in baht. The workshop's
// real list replaces it (issue 16 leaves open where it comes from).
const PARTS: [string, number][] = [
  ["น้ำมันเครื่อง 4 ลิตร (ตัวอย่าง)", 650],
  ["กรองน้ำมันเครื่อง", 120],
  ["กรองอากาศ", 280],
  ["ผ้าเบรกหน้า (ชุด)", 900],
  ["ผ้าเบรกหลัง (ชุด)", 750],
  ["โช้คอัพหน้า", 1450],
  ["โช้คอัพหลัง", 1200],
  ["ลูกหมากปีกนกล่าง", 520],
  ["บูชปีกนก", 180],
  ["ยางแท่นเครื่อง", 690],
  ["สายพานหน้าเครื่อง", 480],
  ["หม้อน้ำ", 2600],
  ["น้ำมันเกียร์ 1 ลิตร", 260],
  ["ยาง 185/65 R15", 1650],
  ["แบตเตอรี่ 12V", 2100],
  ["หลอดไฟหน้า H4", 95],
  ["น้ำยาแอร์ R134a", 450],
  ["วาล์วแก๊ส LPG", 1350],
  ["น็อตล้อ", 25],
  ["ใบปัดน้ำฝน (คู่)", 220],
];

/**
 * The two kinds of tyres the owner counts on paper (issue 61), made up.
 * Their stock is counted, and each Branch starts with a made-up opening count.
 */
const COUNTED_PARTS: [string, number, number][] = [
  ["ยางรถ MG EP (ตัวอย่าง)", 2900, 12],
  ["ยางรถสันดาป (ตัวอย่าง)", 1650, 20],
];

/** The made-up Parts List. Adds what is missing; never changes a price. */
async function seedParts(workshopId: string) {
  const db = forWorkshop(workshopId);
  for (const [name, baht] of PARTS) {
    await db.part.upsert({
      where: { workshopId_name: { workshopId, name } },
      update: {},
      create: { workshopId, name, priceSatang: baht * 100 },
    });
  }
  console.log(`parts: ${PARTS.length} made-up`);
  for (const [name, baht, opening] of COUNTED_PARTS) {
    const part = await db.part.upsert({
      where: { workshopId_name: { workshopId, name } },
      update: {},
      create: { workshopId, name, priceSatang: baht * 100, counted: true },
    });
    if (!part.counted) continue;
    for (const storekeeper of await db.staff.findMany({ where: { role: "STOREKEEPER", active: true } })) {
      const branchId = storekeeper.branchId!;
      if ((await db.stockEntry.count({ where: { branchId, partId: part.id } })) > 0) continue;
      await db.stockEntry.create({
        data: {
          workshopId,
          branchId,
          partId: part.id,
          kind: "OPENING",
          quantity: opening,
          day: parseDateInput(todayInput())!,
          note: "ยอดยกมา (ตัวอย่าง)",
          recordedByStaffId: storekeeper.id,
          recordedByName: storekeeper.name,
        },
      });
    }
  }
  console.log(`counted parts: ${COUNTED_PARTS.length} made-up tyres`);
}

/** The drafted Repair Type list (prisma/repair-types.ts). Adds what is missing. */
async function seedRepairTypes(workshopId: string) {
  const db = forWorkshop(workshopId);
  for (const [position, spec] of DRAFT_REPAIR_TYPES.entries()) {
    const group = await db.repairGroup.upsert({
      where: { workshopId_name: { workshopId, name: spec.group } },
      update: {},
      create: { workshopId, name: spec.group, position },
    });
    for (const [name, payer] of spec.types) {
      await db.repairType.upsert({
        where: { workshopId_name: { workshopId, name } },
        update: {},
        create: {
          workshopId,
          groupId: group.id,
          name,
          payer: payer ?? "CONTRACT_HOLDER",
          countsAsOilChange: name === DRAFT_OIL_CHANGE,
        },
      });
      // Made-up suggestions, filled in only where none is set yet.
      const baht = DRAFT_SUGGESTED_PRICES_BAHT[name];
      if (baht != null) {
        await db.repairType.updateMany({
          where: { name, suggestedPriceSatang: null },
          data: { suggestedPriceSatang: baht * 100 },
        });
      }
    }
  }
  console.log("repair types: drafted list");
}

// Work a Mechanic recorded on the seeded Visits: [plate, Mechanic, Repair
// Type or typed text, note].
const WORK: [string, string, { type: string } | { text: string }, string | null][] = [
  ["ทก 1202", "สมชาย ตัวอย่าง", { type: "ถ่ายน้ำมันเครื่องพร้อมกรอง" }, null],
  ["ทก 1201", "สมชาย ตัวอย่าง", { type: "ถ่ายน้ำมันเครื่องพร้อมกรอง" }, null],
  ["ทข 3410", "สมชาย ตัวอย่าง", { type: "เปลี่ยนผ้าเบรกหน้า" }, "ผ้าเบรกเหลือน้อย"],
  ["ทข 3410", "วิชัย ตัวอย่าง", { text: "ขันน็อตล้อหน้าซ้าย" }, null],
];

/** Made-up work on the seeded Visits, added once. */
async function seedWork(workshopId: string) {
  const db = forWorkshop(workshopId);
  for (const [plate, mechanic, work, note] of WORK) {
    const visit = await db.visit.findFirst({
      where: { car: { plate: normalizePlate(plate) } },
      orderBy: { openedAt: "asc" },
      select: { id: true, branchId: true },
    });
    if (!visit) continue;
    const staff = await db.staff.findFirstOrThrow({ where: { name: mechanic } });
    const type = "type" in work ? await db.repairType.findFirstOrThrow({ where: { name: work.type } }) : null;
    const title = type?.name ?? ("text" in work ? work.text : "");
    if (await db.workItem.findFirst({ where: { visitId: visit.id, title } })) continue;
    await db.workItem.create({
      data: {
        workshopId,
        branchId: visit.branchId,
        visitId: visit.id,
        repairTypeId: type?.id ?? null,
        title,
        note,
        addedByStaffId: staff.id,
        addedByName: staff.name,
      },
    });
    console.log(`created: work on ${plate}`);
  }
}

type SeedVisit = {
  plate: string;
  branch: string;
  /** Who opened it: a Clerk's seeded name. */
  openedBy: string;
  daysAgo: number;
  /** Null: still in the workshop. */
  closedAfterDays: number | null;
  mileageKm: number | null;
  missingReason?: "DISPLAY_BROKEN";
  symptom: string;
};

// Two cars in the workshop now, one at each Branch, and finished Visits so a
// car has history beside the form. ทก 1201 has two mileage readings and an
// oil change, so the oil-change list (issue 31) has a car to estimate once a
// Manager sets the interval.
const VISITS: SeedVisit[] = [
  { plate: "ทก 1201", branch: "สาขา 1", openedBy: "นิภา ตัวอย่าง", daysAgo: 120, closedAfterDays: 1, mileageKm: 152300, symptom: "เปลี่ยนน้ำมันเครื่องตามระยะ" },
  { plate: "ทก 1201", branch: "สาขา 2", openedBy: "อรุณี ตัวอย่าง", daysAgo: 40, closedAfterDays: 1, mileageKm: 158900, symptom: "ยางรั่ว" },
  { plate: "ทก 1202", branch: "สาขา 1", openedBy: "นิภา ตัวอย่าง", daysAgo: 30, closedAfterDays: 1, mileageKm: 401200, symptom: "ถึงรอบเปลี่ยนน้ำมันเครื่อง" },
  { plate: "ทข 3410", branch: "สาขา 1", openedBy: "นิภา ตัวอย่าง", daysAgo: 0, closedAfterDays: null, mileageKm: 288430, symptom: "เบรกมีเสียงดัง" },
  { plate: "ทข 3411", branch: "สาขา 2", openedBy: "อรุณี ตัวอย่าง", daysAgo: 1, closedAfterDays: null, mileageKm: null, missingReason: "DISPLAY_BROKEN", symptom: "แอร์ไม่เย็น" },
];

/** Made-up Visits, each charging the car's Contract Holder. */
async function seedVisits(workshopId: string) {
  const db = forWorkshop(workshopId);
  for (const spec of VISITS) {
    const car = await db.car.findUnique({
      where: { workshopId_plate: { workshopId, plate: normalizePlate(spec.plate) } },
      select: { id: true, contractPeriods: { where: { endsOn: null }, select: { driver: { select: { id: true, name: true } } } } },
    });
    if (!car) continue;
    if ((await db.visit.count({ where: { carId: car.id, symptom: spec.symptom } })) > 0) {
      console.log(`exists: a Visit of ${spec.plate}`);
      continue;
    }
    const holder = car.contractPeriods[0]?.driver;
    const branch = await db.branch.findFirstOrThrow({ where: { name: spec.branch } });
    const opener = await db.staff.findFirstOrThrow({ where: { name: spec.openedBy } });
    const openedAt = new Date(Date.now() - spec.daysAgo * 86_400_000 - 2 * 3_600_000);
    await db.$transaction(async (tx) => {
      const number = await allocateVisitNumber(tx, workshopId);
      await tx.visit.create({
        data: {
          workshopId,
          branchId: branch.id,
          carId: car.id,
          number,
          openedAt,
          openedByStaffId: opener.id,
          openedByName: opener.name,
          ...(spec.closedAfterDays == null
            ? {}
            : {
                closedAt: new Date(openedAt.getTime() + spec.closedAfterDays * 86_400_000),
                closedByStaffId: opener.id,
                closedByName: opener.name,
                // Made-up past Visits, from before closing was built: no bill.
                noRepairReason: "ข้อมูลตัวอย่าง ไม่มีใบแจ้งซ่อม",
              }),
          mileageKm: spec.mileageKm,
          mileageMissingReason: spec.missingReason ?? null,
          symptom: spec.symptom,
          chargedDriverId: holder?.id ?? null,
          chargedName: holder?.name ?? "ไม่ทราบชื่อ (ตัวอย่าง)",
        },
      });
    });
    console.log(`created: a Visit of ${spec.plate}`);
  }
}

/** Made-up cars and the people behind them. */
async function seedCars(workshopId: string) {
  const cooperativeIds: string[] = [];
  for (const name of COOPERATIVES) {
    const row = await prismaUnscoped.cooperative.upsert({
      where: { workshopId_name: { workshopId, name } },
      update: {},
      create: { workshopId, name },
    });
    cooperativeIds.push(row.id);
  }

  // People are matched by name: every seeded name is unique and invented.
  const driverIds = new Map<string, string>();
  for (const spec of DRIVERS) {
    const existing = await prismaUnscoped.driver.findFirst({ where: { workshopId, name: spec.name } });
    const row =
      existing ??
      (await prismaUnscoped.driver.create({
        data: {
          workshopId,
          name: spec.name,
          phone: spec.phone ? normalizePhone(spec.phone) : null,
          lineContact: spec.line ?? null,
        },
      }));
    driverIds.set(spec.name, row.id);
  }

  for (const spec of CARS) {
    const plate = normalizePlate(spec.plate);
    const existing = await prismaUnscoped.car.findUnique({
      where: { workshopId_plate: { workshopId, plate } },
    });
    if (existing) {
      console.log(`exists: car ${spec.plate}`);
      continue;
    }
    const car = await prismaUnscoped.car.create({
      data: { workshopId, plate, province: spec.province, cooperativeId: cooperativeIds[spec.cooperative]! },
    });
    for (const [index, [name, startsOn]] of spec.holders.entries()) {
      const next = spec.holders[index + 1];
      await prismaUnscoped.contractPeriod.create({
        data: {
          workshopId,
          carId: car.id,
          driverId: driverIds.get(name)!,
          startsOn: new Date(`${startsOn}T00:00:00Z`),
          endsOn: next ? new Date(`${next[1]}T00:00:00Z`) : null,
        },
      });
    }
    for (const name of spec.regulars ?? []) {
      await prismaUnscoped.regularDriver.create({
        data: { workshopId, carId: car.id, driverId: driverIds.get(name)! },
      });
    }
    console.log(`created: car ${spec.plate}`);
  }
}

main()
  .then(() => prismaUnscoped.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prismaUnscoped.$disconnect();
    process.exit(1);
  });
