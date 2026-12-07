import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { carHistory } from "@/lib/car-history";
import { createCar, createCooperative } from "@/lib/cars";
import { closeWithoutRepair, type Closer } from "@/lib/closing";
import { prismaUnscoped } from "@/lib/db";
import { MAX_PHOTO_BYTES } from "@/lib/photo-resize";
import { addPhoto, jpegSize, listPhotos, MAX_PHOTOS_PER_VISIT, photoImage, removePhoto } from "@/lib/photos";
import { openVisit } from "@/lib/visits";
import { createFixture, type Fixture } from "./fixture";

/**
 * Issue 26: photos on a Visit. One test or more per rule and per "Done when"
 * line. Everyone and every car here is made up; the "photos" are made-up
 * JPEG headers, not pictures of anything.
 */

const run = `ph-${Date.now()}`;
let f: Fixture;
let coopId: string;
let plates = 0;

const as = (who: Fixture["clerkA"]): Closer => ({ ...f.actor(who), staffId: who.id, name: who.name });

/** A JPEG as far as its header goes: start, a frame of width × height, padding, end. */
function jpeg(width: number, height: number, padding = 16): Uint8Array<ArrayBuffer> {
  const frame = [0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03];
  frame.push(0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01);
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  return new Uint8Array([0xff, 0xd8, ...app0, ...frame, ...new Array(padding).fill(0), 0xff, 0xd9]);
}

async function openAt(clerk: Fixture["clerkA"]) {
  const car = await createCar(forStaff(f.actor(f.clerkA)), f.workshopId, { plate: `6ภถ${1000 + ++plates}`, cooperativeId: coopId });
  if (!car.ok) throw new Error(car.error);
  const visit = await openVisit(as(clerk), { carId: car.id, mileage: "1000", symptom: "กันชนบุบ", chargedName: "ผู้ถือสัญญา ทดสอบ" });
  if (!visit.ok) throw new Error(visit.error);
  return { carId: car.id, visitId: visit.id };
}

async function added(who: Fixture["clerkA"], visitId: string, image = jpeg(1600, 1200)) {
  const result = await addPhoto(as(who), visitId, image);
  if (!result.ok) throw new Error(result.error);
  return result.id;
}

beforeAll(async () => {
  f = await createFixture(run);
  const coop = await createCooperative(forStaff(f.actor(f.manager)), f.workshopId, "สหกรณ์ทดสอบ");
  if (!coop.ok) throw new Error(coop.error);
  coopId = coop.id;
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("adding photos", () => {
  it("a Mechanic adds a photo on the Tablet and it appears on the Visit, with who added it", async () => {
    const { visitId } = await openAt(f.clerkA);
    const image = jpeg(1600, 1200);
    const id = await added(f.mechanicA, visitId, image);
    const listed = await listPhotos(forStaff(f.actor(f.clerkA)), visitId);
    expect(listed).toMatchObject([{ id, width: 1600, height: 1200, addedByName: f.mechanicA.name }]);
    expect(listed[0]).not.toHaveProperty("image");
    expect(new Uint8Array((await photoImage(forStaff(f.actor(f.mechanicA)), id))!)).toEqual(image);
  });

  it("the Clerk and the Manager add photos too; the Storekeeper and Sales cannot", async () => {
    const { visitId } = await openAt(f.clerkA);
    await added(f.clerkA, visitId);
    await added(f.manager, visitId);
    for (const who of [f.storekeeperA, f.salesA]) {
      await expect(addPhoto(as(who), visitId, jpeg(10, 10))).rejects.toBeInstanceOf(AccessError);
    }
    expect(await listPhotos(forStaff(f.actor(f.clerkA)), visitId)).toHaveLength(2);
  });

  it("takes only a small JPEG: its size comes from the file, never from the browser", async () => {
    const { visitId } = await openAt(f.clerkA);
    expect(await addPhoto(as(f.mechanicA), visitId, new TextEncoder().encode("<svg/>"))).toEqual({ ok: false, error: "photoInvalid" });
    expect(await addPhoto(as(f.mechanicA), visitId, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toEqual({ ok: false, error: "photoInvalid" });
    expect(await addPhoto(as(f.mechanicA), visitId, jpeg(1600, 1200, MAX_PHOTO_BYTES))).toEqual({ ok: false, error: "photoTooLarge" });
    expect(await addPhoto(as(f.mechanicA), visitId, jpeg(5000, 100))).toEqual({ ok: false, error: "photoTooLarge" });
    expect(jpegSize(jpeg(1280, 960))).toEqual({ width: 1280, height: 960 });
  });

  it("stops at the most a Visit holds", async () => {
    const { visitId } = await openAt(f.clerkA);
    const rows = Array.from({ length: MAX_PHOTOS_PER_VISIT }, () => ({
      workshopId: f.workshopId,
      branchId: f.branchA.id,
      visitId,
      addedByStaffId: f.clerkA.id,
      addedByName: "x",
      image: jpeg(10, 10),
      width: 10,
      height: 10,
    }));
    await prismaUnscoped.visitPhoto.createMany({ data: rows });
    expect(await addPhoto(as(f.clerkA), visitId, jpeg(10, 10))).toEqual({ ok: false, error: "tooManyPhotos" });
    // The database holds the limit too, so two uploads at the same moment
    // cannot both pass the count.
    await expect(prismaUnscoped.visitPhoto.create({ data: rows[0] })).rejects.toThrow(/at most 40/);
    expect(await prismaUnscoped.visitPhoto.count({ where: { visitId } })).toBe(MAX_PHOTOS_PER_VISIT);
  });
});

describe("who sees a photo", () => {
  it("staff of another Branch cannot open the photo's address, list it or remove it", async () => {
    const { visitId } = await openAt(f.clerkA);
    const id = await added(f.mechanicA, visitId);
    for (const who of [f.clerkB, f.mechanicB]) {
      expect(await photoImage(forStaff(f.actor(who)), id), who.role).toBeNull();
      expect(await listPhotos(forStaff(f.actor(who)), visitId)).toEqual([]);
    }
    expect(await removePhoto(as(f.clerkB), id)).toEqual({ ok: false, error: "notFound" });
    // A Manager sees every Branch's.
    expect(await photoImage(forStaff(f.actor(f.manager)), id)).not.toBeNull();
    // Roles that do not see photos are refused outright.
    for (const who of [f.storekeeperA, f.salesA]) {
      await expect(photoImage(forStaff(f.actor(who)), id)).rejects.toBeInstanceOf(AccessError);
    }
  });

  it("they show in the car's history, for the Visits in the person's own Branch", async () => {
    const { carId, visitId } = await openAt(f.clerkA);
    const id = await added(f.mechanicA, visitId);
    const mine = (await carHistory(f.actor(f.clerkA), carId))!;
    expect(mine.visits[0].photos).toMatchObject([{ id, width: 1600, height: 1200 }]);
    const theirs = (await carHistory(f.actor(f.clerkB), carId))!;
    expect(theirs.visits[0].inReach).toBe(false);
    expect(theirs.visits[0].photos).toEqual([]);
  });
});

describe("removing photos", () => {
  it("while the Visit is open: a Mechanic their own, the counter any", async () => {
    const { visitId } = await openAt(f.clerkA);
    const byClerk = await added(f.clerkA, visitId);
    const byMechanic = await added(f.mechanicA, visitId);
    expect(await removePhoto(as(f.mechanicA), byClerk)).toEqual({ ok: false, error: "notYours" });
    expect(await removePhoto(as(f.mechanicA), byMechanic)).toEqual({ ok: true });
    expect(await removePhoto(as(f.clerkA), byClerk)).toEqual({ ok: true });
    expect(await listPhotos(forStaff(f.actor(f.clerkA)), visitId)).toEqual([]);
  });

  it("not after the Visit is closed, nor can one be added; the database refuses it too", async () => {
    const { visitId } = await openAt(f.clerkA);
    const id = await added(f.mechanicA, visitId);
    const closed = await closeWithoutRepair(as(f.clerkA), visitId, "ลูกค้าไม่ซ่อม");
    if (!closed.ok) throw new Error(closed.error);
    expect(await removePhoto(as(f.mechanicA), id)).toEqual({ ok: false, error: "visitClosed" });
    expect(await removePhoto(as(f.manager), id)).toEqual({ ok: false, error: "visitClosed" });
    expect(await addPhoto(as(f.clerkA), visitId, jpeg(10, 10))).toEqual({ ok: false, error: "visitClosed" });
    await expect(prismaUnscoped.visitPhoto.delete({ where: { id } })).rejects.toThrow();
    await expect(prismaUnscoped.visitPhoto.update({ where: { id }, data: { width: 2 } })).rejects.toThrow();
    expect(await listPhotos(forStaff(f.actor(f.clerkA)), visitId)).toHaveLength(1);
  });
});
