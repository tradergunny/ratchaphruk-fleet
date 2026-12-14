import bcrypt from "bcryptjs";
import { prismaUnscoped } from "../lib/db";
import type { StaffRole } from "../lib/generated/prisma/enums";
import { addDaysInput, parseDateInput, todayInput } from "../lib/dates";
import { normalizePhone, normalizePlate } from "../lib/normalize";
import { forWorkshop } from "../lib/tenant";
import { DRAFT_OIL_CHANGE, DRAFT_REPAIR_TYPES, DRAFT_SUGGESTED_PRICES_BAHT } from "./repair-types";
import { seedStory, wipeDemo } from "./seed-story";

// Made-up data only. No real person's name, phone or LINE contact goes in
// before the workshop signs the data permission (decision 21, issue 35), so
// every name here is invented and says so.
//
// One Workshop with two Branches and someone in every role, so each way of
// signing in can be tried on a fresh clone, and made-up cars with their
// Cooperatives, Contract Holders and regular Drivers (issue 13), the drafted
// Repair Type list (issue 15), a made-up Parts List (issue 16), and a made-up
// working week on top of them (prisma/seed-story.ts): Visits in every status,
// signed Parts Requisitions, Repair Bills, Appointments and photos.
// Idempotent: safe to re-run. The working week is made once and is dated
// from the moment it was seeded; SEED_RESET=1 wipes the demo Workshop's
// records and makes them again, dated from now.

// The cooperative the product is being built with lends the demo its name,
// marked as an example (ruled by the founder for the 2026-12 pitch). Every
// person, plate and phone under it is still invented.
const WORKSHOP_NAME = "สหกรณ์ราชพฤกษ์แท็กซี่ จำกัด (ตัวอย่าง)";
/** What the demo Workshop was called before: found under these and renamed. */
const FORMER_WORKSHOP_NAMES = ["อู่ตัวอย่าง"];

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
  { name: "สุรชัย ตัวอย่าง", phone: "000-000-0109" },
  { name: "วันเพ็ญ ตัวอย่าง", phone: "000-000-0110" },
  { name: "อำนาจ ตัวอย่าง", phone: "000-000-0111" },
  { name: "พิศมัย ตัวอย่าง", phone: "000-000-0112" },
  { name: "ณรงค์ ตัวอย่าง", phone: "000-000-0113" },
  { name: "รัตนา ตัวอย่าง" },
  { name: "สมหมาย ตัวอย่าง", phone: "000-000-0115" },
  { name: "ละเอียด ตัวอย่าง", phone: "000-000-0116" },
  { name: "ไพโรจน์ ตัวอย่าง", phone: "000-000-0117" },
  { name: "อุไร ตัวอย่าง", phone: "000-000-0118" },
  { name: "เกรียงไกร ตัวอย่าง", phone: "000-000-0119" },
  { name: "บุญเรือน ตัวอย่าง", phone: "000-000-0120" },
];

type SeedCar = {
  plate: string;
  province: string | null;
  cooperative: number;
  /** Renters over time, oldest first: [driver name, first day]. */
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
  // More cars, so the working week (prisma/seed-story.ts) has a workshop's worth.
  { plate: "ทข 3412", province: "กรุงเทพมหานคร", cooperative: 1, holders: [["สุรชัย ตัวอย่าง", "2025-02-14"]] },
  { plate: "ทง 7009", province: "กรุงเทพมหานคร", cooperative: 0, holders: [["วันเพ็ญ ตัวอย่าง", "2024-11-01"]] },
  { plate: "ทจ 2215", province: "กรุงเทพมหานคร", cooperative: 0, holders: [["อำนาจ ตัวอย่าง", "2025-05-20"]] },
  { plate: "ทจ 2216", province: "กรุงเทพมหานคร", cooperative: 0, holders: [["พิศมัย ตัวอย่าง", "2026-02-03"]] },
  { plate: "ทฉ 4102", province: "นนทบุรี", cooperative: 1, holders: [["ณรงค์ ตัวอย่าง", "2024-07-18"]] },
  { plate: "ทฉ 4103", province: "นนทบุรี", cooperative: 1, holders: [["รัตนา ตัวอย่าง", "2025-12-01"]] },
  { plate: "ทช 6301", province: "กรุงเทพมหานคร", cooperative: 2, holders: [["สมหมาย ตัวอย่าง", "2026-03-09"]] },
  { plate: "ทช 6302", province: "กรุงเทพมหานคร", cooperative: 2, holders: [["ละเอียด ตัวอย่าง", "2025-08-25"]] },
  { plate: "1ทค 5522", province: "กรุงเทพมหานคร", cooperative: 2, holders: [["ไพโรจน์ ตัวอย่าง", "2026-06-15"]] },
  { plate: "ทฌ 8120", province: "ปทุมธานี", cooperative: 0, holders: [["อุไร ตัวอย่าง", "2025-01-06"]] },
  { plate: "ทญ 9044", province: "กรุงเทพมหานคร", cooperative: 1, holders: [["เกรียงไกร ตัวอย่าง", "2025-10-10"]] },
  // Flagged to the office: its driver seems to have left it (issue 33).
  { plate: "ทญ 9045", province: "กรุงเทพมหานคร", cooperative: 1, holders: [["บุญเรือน ตัวอย่าง", "2026-05-02"]] },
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

  const former = await prismaUnscoped.workshop.findFirst({ where: { name: { in: FORMER_WORKSHOP_NAMES } } });
  const workshop =
    (await prismaUnscoped.workshop.findFirst({ where: { name: WORKSHOP_NAME } })) ??
    (former
      ? await prismaUnscoped.workshop.update({ where: { id: former.id }, data: { name: WORKSHOP_NAME } })
      : await prismaUnscoped.workshop.create({ data: { name: WORKSHOP_NAME } }));
  console.log(`workshop: ${workshop.name} (${workshop.id})`);

  if (process.env.SEED_RESET === "1") {
    // Only where every record is made up: a local database, or the demo address.
    if (!isLocalDatabase() && process.env.DEMO_DATA !== "1") {
      throw new Error("Refusing SEED_RESET on a hosted database without DEMO_DATA=1: it deletes the Workshop's records.");
    }
    await wipeDemo(workshop.id);
  }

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
  await seedRepairTypes(workshop.id);
  await seedParts(workshop.id);
  await seedStory(workshop.id);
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
 * Their stock is counted, and each Branch starts with a made-up opening
 * count two weeks back, so the tyres handed out in the working week
 * (prisma/seed-story.ts) come off it.
 */
const STOCK_OPENED_DAYS_AGO = 14;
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
  const opened = addDaysInput(todayInput(), -STOCK_OPENED_DAYS_AGO);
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
          day: parseDateInput(opened)!,
          createdAt: new Date(`${opened}T09:00:00+07:00`),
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

  for (const [at, spec] of CARS.entries()) {
    const plate = normalizePlate(spec.plate);
    // What an owner's list would say about the car (M9 decision 46): every
    // fourth car an electric MG, the rest a Toyota on gas, so the demo shows
    // both marks. One car has none, as a car typed in at the counter has.
    const details =
      spec.plate === "ทค 5521"
        ? {}
        : at % 4 === 3
          ? { brand: "MG", model: "EP Plus", fuel: "รถยนต์ไฟฟ้า", rentalStatus: "รถปล่อยเช่า", portfolio: "0002 ตัวอย่าง EV" }
          : { brand: "TOYOTA", model: "ALTIS 1.6G AUTO", fuel: at % 3 === 0 ? "LPG" : "NGV", rentalStatus: "รถปล่อยเช่า", portfolio: "0001 ตัวอย่าง" };
    const existing = await prismaUnscoped.car.findUnique({
      where: { workshopId_plate: { workshopId, plate } },
    });
    if (existing) {
      // A database seeded before cars had these: fill them in once.
      if (!existing.brand && "brand" in details) {
        await prismaUnscoped.car.update({ where: { id: existing.id }, data: details });
        console.log(`updated: car ${spec.plate} (${details.brand})`);
      } else {
        console.log(`exists: car ${spec.plate}`);
      }
      continue;
    }
    const car = await prismaUnscoped.car.create({
      data: { workshopId, plate, province: spec.province, cooperativeId: cooperativeIds[spec.cooperative]!, ...details },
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
