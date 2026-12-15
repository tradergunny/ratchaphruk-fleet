import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import {
  addRegularDriver,
  changeContractHolder,
  createCar,
  createCooperative,
  CARS_PAGE_SIZE,
  findCars,
  listCars,
  removeRegularDriver,
} from "@/lib/cars";
import { parseDateInput } from "@/lib/dates";
import { prismaUnscoped } from "@/lib/db";
import { createFixture, type Fixture } from "./fixture";

/**
 * Issue 13: cars with their Cooperative, Contract Holder and regular
 * Drivers, through each person's own client (lib/access.ts). Everyone here
 * is made up.
 */

const run = `car-${Date.now()}`;
let f: Fixture;
let coopA: { id: string };
let coopB: { id: string };

const day = (value: string) => parseDateInput(value)!;
const clerk = () => forStaff(f.actor(f.clerkA));

beforeAll(async () => {
  f = await createFixture(run);
  const manager = forStaff(f.actor(f.manager));
  const a = await createCooperative(manager, f.workshopId, "สหกรณ์ทดสอบ ก");
  const b = await createCooperative(manager, f.workshopId, "สหกรณ์ทดสอบ ข");
  if (!a.ok || !b.ok) throw new Error("fixture Cooperatives");
  coopA = a;
  coopB = b;
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

async function newCar(plate: string, cooperativeId = coopA.id) {
  const result = await createCar(clerk(), f.workshopId, { plate, cooperativeId });
  if (!result.ok) throw new Error(`car ${plate}: ${result.error}`);
  return result;
}

async function periods(carId: string) {
  return prismaUnscoped.contractPeriod.findMany({
    where: { carId },
    orderBy: { startsOn: "asc" },
    include: { driver: true },
  });
}

describe("a car is found by part of its plate", () => {
  it("ignores spacing, dashes and the province, and puts an exact match first", async () => {
    await newCar("1ทก 5501");
    await newCar("ทก-55");
    const found = await findCars(clerk(), "ทก 55");
    expect(found.map((car) => car.plate)).toEqual(["ทก55", "1ทก5501"]);
    expect((await findCars(clerk(), "5501")).map((car) => car.plate)).toEqual(["1ทก5501"]);
    expect(await findCars(clerk(), "  ")).toEqual([]);
  });

  it("shows the Cooperative, the Contract Holder and the regular Drivers", async () => {
    const car = await newCar("2ทก 7001", coopB.id);
    await changeContractHolder(clerk(), f.workshopId, car.id, { name: "ผู้ถือสัญญา ทดสอบ", phone: "000-000-0001" }, day("2026-01-05"));
    await addRegularDriver(clerk(), f.workshopId, car.id, { name: "คนขับกะดึก ทดสอบ", lineContact: "test-line-01" });

    const [found] = await findCars(clerk(), "2ทก7001");
    expect(found).toMatchObject({
      plate: "2ทก7001",
      cooperative: { name: "สหกรณ์ทดสอบ ข" },
      contract: { driver: { name: "ผู้ถือสัญญา ทดสอบ", phone: "0000000001" } },
      regularDrivers: [{ driver: { name: "คนขับกะดึก ทดสอบ", lineContact: "test-line-01" } }],
    });
    expect(found!.contract!.startsOn.toISOString()).toBe("2026-01-05T00:00:00.000Z");
  });

  it("is the same car from every Branch: cars are Workshop-wide", async () => {
    const fromB = await findCars(forStaff(f.actor(f.clerkB)), "2ทก7001");
    expect(fromB).toHaveLength(1);
    const fromSales = await findCars(forStaff(f.actor(f.salesA)), "2ทก7001");
    expect(fromSales[0]?.contract?.driver.name).toBe("ผู้ถือสัญญา ทดสอบ");
  });

  it("is not something a Mechanic or Storekeeper can do: the people behind a car are not theirs to read", async () => {
    await expect(findCars(forStaff(f.actor(f.mechanicA)), "2ทก")).rejects.toThrow(AccessError);
    await expect(findCars(forStaff(f.actor(f.storekeeperA)), "2ทก")).rejects.toThrow(AccessError);
    // The car itself and its Cooperative they may see: a Visit names its car.
    const mechanic = forStaff(f.actor(f.mechanicA));
    const car = await mechanic.car.findFirst({
      where: { plate: "2ทก7001" },
      select: { plate: true, cooperative: { select: { name: true } } },
    });
    expect(car).toEqual({ plate: "2ทก7001", cooperative: { name: "สหกรณ์ทดสอบ ข" } });
  });
});

describe("a car that is not found is created at the counter", () => {
  it("is stored in its normalized form, with no Contract Holder", async () => {
    const result = await createCar(clerk(), f.workshopId, {
      plate: " 3ทก-80.01 ",
      province: "  กรุงเทพมหานคร ",
      cooperativeId: coopA.id,
    });
    expect(result).toMatchObject({ ok: true, plate: "3ทก8001" });
    const [car] = await findCars(clerk(), "3ทก8001");
    expect(car).toMatchObject({ province: "กรุงเทพมหานคร", contract: null, regularDrivers: [] });
  });

  it("a plate is unique in the Workshop, whatever its spacing or province", async () => {
    await newCar("4ทก 9001");
    for (const plate of ["4ทก9001", "4 ทก 9001", "4ทก-9001"]) {
      expect(
        await createCar(forStaff(f.actor(f.clerkB)), f.workshopId, {
          plate,
          province: "นนทบุรี",
          cooperativeId: coopB.id,
        }),
        plate,
      ).toEqual({ ok: false, error: "plateTaken" });
    }
  });

  it("says what is wrong with the form", async () => {
    const db = clerk();
    expect(await createCar(db, f.workshopId, { plate: " - ", cooperativeId: coopA.id })).toEqual({
      ok: false,
      error: "required",
    });
    expect(await createCar(db, f.workshopId, { plate: "5ทก1", cooperativeId: "" })).toEqual({
      ok: false,
      error: "required",
    });
    expect(await createCar(db, f.workshopId, { plate: "5ทก1", cooperativeId: "nope" })).toEqual({
      ok: false,
      error: "notFound",
    });
    expect(
      await createCar(db, f.workshopId, { plate: "1234567890123456789", cooperativeId: coopA.id }),
    ).toEqual({ ok: false, error: "plateTooLong" });
  });

  it("only the counter creates cars, and only a Manager adds a Cooperative", async () => {
    for (const who of [f.mechanicA, f.storekeeperA, f.salesA]) {
      await expect(
        createCar(forStaff(f.actor(who)), f.workshopId, { plate: `6ทก${who.role}`, cooperativeId: coopA.id }),
        who.role,
      ).rejects.toThrow(AccessError);
    }
    await expect(createCooperative(clerk(), f.workshopId, "สหกรณ์ใหม่")).rejects.toThrow(AccessError);
    expect(await createCooperative(forStaff(f.actor(f.manager)), f.workshopId, " สหกรณ์ทดสอบ   ก ")).toEqual({
      ok: false,
      error: "cooperativeTaken",
    });
  });
});

describe("changing a car's Contract Holder", () => {
  it("ends the old period, starts a new one, and keeps the old one", async () => {
    const car = await newCar("7ทก 1001");
    const first = await changeContractHolder(clerk(), f.workshopId, car.id, { name: "คนแรก ทดสอบ" }, day("2026-03-01"));
    expect(first.ok).toBe(true);
    const second = await changeContractHolder(clerk(), f.workshopId, car.id, { name: "คนที่สอง ทดสอบ" }, day("2026-09-15"));
    expect(second.ok).toBe(true);

    const rows = await periods(car.id);
    expect(
      rows.map((row) => [row.driver.name, row.startsOn.toISOString().slice(0, 10), row.endsOn?.toISOString().slice(0, 10) ?? null]),
    ).toEqual([
      ["คนแรก ทดสอบ", "2026-03-01", "2026-09-15"],
      ["คนที่สอง ทดสอบ", "2026-09-15", null],
    ]);
    const [found] = await findCars(clerk(), "7ทก1001");
    expect(found?.contract?.driver.name).toBe("คนที่สอง ทดสอบ");
  });

  it("can name someone already known instead of typing them again", async () => {
    const car = await newCar("7ทก 1002");
    const known = await prismaUnscoped.driver.create({
      data: { workshopId: f.workshopId, name: "รู้จักแล้ว ทดสอบ" },
    });
    expect(
      await changeContractHolder(clerk(), f.workshopId, car.id, { driverId: known.id }, day("2026-04-01")),
    ).toMatchObject({ ok: true });
    expect(
      await changeContractHolder(clerk(), f.workshopId, car.id, { driverId: known.id }, day("2026-05-01")),
    ).toEqual({ ok: false, error: "alreadyContractHolder" });
    expect(await prismaUnscoped.driver.count({ where: { workshopId: f.workshopId, name: "รู้จักแล้ว ทดสอบ" } })).toBe(1);
  });

  it("refuses a start before the current period's, a bad date and a bad phone, and writes nothing", async () => {
    const car = await newCar("7ทก 1003");
    await changeContractHolder(clerk(), f.workshopId, car.id, { name: "ปัจจุบัน ทดสอบ" }, day("2026-06-01"));
    const drivers = await prismaUnscoped.driver.count({ where: { workshopId: f.workshopId } });

    expect(
      await changeContractHolder(clerk(), f.workshopId, car.id, { name: "ย้อนหลัง ทดสอบ" }, day("2026-05-31")),
    ).toEqual({ ok: false, error: "startsBeforeCurrent" });
    expect(await changeContractHolder(clerk(), f.workshopId, car.id, { name: "x" }, null)).toEqual({
      ok: false,
      error: "invalidDate",
    });
    expect(
      await changeContractHolder(clerk(), f.workshopId, car.id, { name: "x", phone: "12345" }, day("2026-07-01")),
    ).toEqual({ ok: false, error: "invalidPhone" });
    expect(
      await changeContractHolder(clerk(), f.workshopId, car.id, { name: "   " }, day("2026-07-01")),
    ).toEqual({ ok: false, error: "required" });

    expect(await periods(car.id)).toHaveLength(1);
    expect(await prismaUnscoped.driver.count({ where: { workshopId: f.workshopId } })).toBe(drivers);
  });

  it("a phone is not an identity: two people may share one", async () => {
    const car = await newCar("7ทก 1004");
    await changeContractHolder(clerk(), f.workshopId, car.id, { name: "พี่ ทดสอบ", phone: "0000000009" }, day("2026-01-01"));
    await addRegularDriver(clerk(), f.workshopId, car.id, { name: "น้อง ทดสอบ", phone: "000 000 0009" });
    expect(await prismaUnscoped.driver.count({ where: { workshopId: f.workshopId, phone: "0000000009" } })).toBe(2);
  });

  it("the database allows only one open period per car", async () => {
    const car = await newCar("7ทก 1005");
    const driver = await prismaUnscoped.driver.create({ data: { workshopId: f.workshopId, name: "x" } });
    const row = { workshopId: f.workshopId, carId: car.id, driverId: driver.id };
    await prismaUnscoped.contractPeriod.create({ data: { ...row, startsOn: day("2026-01-01") } });
    await expect(
      prismaUnscoped.contractPeriod.create({ data: { ...row, startsOn: day("2026-02-01") } }),
    ).rejects.toThrow();
    await expect(
      prismaUnscoped.contractPeriod.create({
        data: { ...row, startsOn: day("2026-02-01"), endsOn: day("2026-01-31") },
      }),
    ).rejects.toThrow();
  });

  it("Sales may read who holds a contract but not change it", async () => {
    const car = await newCar("7ทก 1006");
    await expect(
      changeContractHolder(forStaff(f.actor(f.salesA)), f.workshopId, car.id, { name: "x" }, day("2026-01-01")),
    ).rejects.toThrow(AccessError);
  });
});

describe("regular Drivers", () => {
  it("are added and removed; the person stays", async () => {
    const car = await newCar("8ทก 2001");
    const added = await addRegularDriver(clerk(), f.workshopId, car.id, { name: "กะเช้า ทดสอบ" });
    if (!added.ok) throw new Error(added.error);
    const driverId = (await prismaUnscoped.regularDriver.findUniqueOrThrow({ where: { id: added.id } })).driverId;
    expect(await addRegularDriver(clerk(), f.workshopId, car.id, { driverId })).toEqual({
      ok: false,
      error: "alreadyRegularDriver",
    });

    expect(await removeRegularDriver(clerk(), added.id)).toEqual({ ok: true });
    expect(await removeRegularDriver(clerk(), added.id)).toEqual({ ok: false, error: "notFound" });
    expect(await prismaUnscoped.driver.findUnique({ where: { id: driverId } })).not.toBeNull();
  });

  it("are people who drive it WITHOUT holding its contract", async () => {
    const car = await newCar("8ทก 2002");
    const regular = await addRegularDriver(clerk(), f.workshopId, car.id, { name: "จะได้สัญญา ทดสอบ" });
    if (!regular.ok) throw new Error(regular.error);
    const { driverId } = await prismaUnscoped.regularDriver.findUniqueOrThrow({ where: { id: regular.id } });

    // Becoming the Contract Holder takes them off the regular list.
    await changeContractHolder(clerk(), f.workshopId, car.id, { driverId }, day("2026-02-01"));
    const [found] = await findCars(clerk(), "8ทก2002");
    expect(found?.contract?.driver.id).toBe(driverId);
    expect(found?.regularDrivers).toEqual([]);

    // And the Contract Holder cannot be added as one.
    expect(await addRegularDriver(clerk(), f.workshopId, car.id, { driverId })).toEqual({
      ok: false,
      error: "alreadyContractHolder",
    });
  });
});

describe("the list of every car (M9 decision 49)", () => {
  it("is read a page at a time by plate, each car with its Renter, and narrowed by what the owner's list says", async () => {
    const [rented, returned] = ["8ลก7001", "8ลก7002"];
    const a = await createCar(clerk(), f.workshopId, {
      plate: rented,
      cooperativeId: coopA.id,
      details: { brand: "MG", portfolio: "0009 รายการ ทดสอบ", rentalStatus: "รถปล่อยเช่า" },
    });
    const b = await createCar(clerk(), f.workshopId, {
      plate: returned,
      cooperativeId: coopB.id,
      details: { brand: "TOYOTA", portfolio: "0009 รายการ ทดสอบ", rentalStatus: "คืนรถ" },
    });
    if (!a.ok || !b.ok) throw new Error("fixture cars");
    await changeContractHolder(clerk(), f.workshopId, a.id, { name: "สมมติ ในรายการ", phone: "081-000-0150" }, day("2026-01-05"));

    const both = await listCars(clerk(), { portfolio: "0009 รายการ ทดสอบ" }, 1);
    expect(both.total).toBe(2);
    expect(both.cars.map((car) => [car.plate, car.renter?.name ?? null])).toEqual([
      [rented, "สมมติ ในรายการ"],
      [returned, null],
    ]);
    expect((await listCars(clerk(), { portfolio: "0009 รายการ ทดสอบ", rentalStatus: "คืนรถ" }, 1)).cars.map((car) => car.plate)).toEqual([returned]);
    expect((await listCars(clerk(), { portfolio: "0009 รายการ ทดสอบ", brand: "MG" }, 1)).cars.map((car) => car.plate)).toEqual([rented]);
    expect((await listCars(clerk(), { portfolio: "0009 รายการ ทดสอบ", cooperativeId: coopB.id }, 1)).cars.map((car) => car.plate)).toEqual([returned]);
    // The search reads a plate, whatever its spacing, or a Renter's name.
    expect((await listCars(clerk(), { search: "8ลก 7002" }, 1)).cars.map((car) => car.plate)).toEqual([returned]);
    expect((await listCars(clerk(), { search: "ในรายการ" }, 1)).cars.map((car) => car.plate)).toEqual([rented]);
  });

  it("a page past the end is the last page, and a page holds no more than its size", async () => {
    const list = await listCars(clerk(), {}, 9999);
    expect(list.page).toBe(list.pages);
    expect(list.cars.length).toBeLessThanOrEqual(CARS_PAGE_SIZE);
    expect(list.cars.length).toBeGreaterThan(0);
  });

  it("is not something a Mechanic can read: it names people", async () => {
    await expect(listCars(forStaff(f.actor(f.mechanicA)), {}, 1)).rejects.toThrow(AccessError);
  });
});
