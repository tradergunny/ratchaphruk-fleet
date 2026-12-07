import { AccessError, forStaff, type Actor, type StaffDb } from "@/lib/access";
import { isCheckViolation } from "@/lib/db-errors";
import { can } from "@/lib/permissions";
import { MAX_PHOTO_BYTES } from "@/lib/photo-resize";

/**
 * Photos on a Visit (issue 26, decision 34; CONTEXT.md: Visit): the damage on
 * arrival, the worn part, the finished repair.
 *
 * - The Mechanic or the counter adds them to an open Visit, from the Tablet's
 *   camera or from the device. The device makes each one smaller first
 *   (lib/photo-resize.ts), so a slow connection still works; this side only
 *   accepts a JPEG that is already small.
 * - A photo can be removed while the Visit is open: a Mechanic removes their
 *   own, the counter any. Once the Visit is closed they no longer change
 *   (the database refuses it too).
 * - They show on the Visit and in the car's history. They are never on the
 *   Repair Bill and never sent to the driver.
 * - Every read goes through the person's own client, so staff of another
 *   Branch cannot open one, even by its address.
 */

export type PhotoError = "notFound" | "visitClosed" | "notYours" | "photoInvalid" | "photoTooLarge" | "tooManyPhotos";
export type PhotoResult<T = unknown> = ({ ok: true } & T) | { ok: false; error: PhotoError };

/** Who adds or removes a photo. */
export type Photographer = Actor & { staffId: string; name: string };

/** Enough for any repair; more means something is wrong. The database holds the same limit. */
export const MAX_PHOTOS_PER_VISIT = 40;
const MAX_SIDE_ACCEPTED = 4096;

const fail = (error: PhotoError) => ({ ok: false, error }) as const;

function clientFor(photographer: Photographer) {
  if (!can(photographer.role, "photo.add")) throw new AccessError(`a ${photographer.role} cannot add photos`);
  return forStaff(photographer);
}

/**
 * The width and height written in a JPEG's own header, or null when the
 * bytes are not a JPEG. What the browser claims is never trusted.
 */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    // Fill bytes and markers that stand alone.
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    if (length < 2) return null;
    // A start-of-frame marker carries the size: SOF0 to SOF15, but not DHT,
    // JPG or DAC, which share the range.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (at + 9 > bytes.length) return null;
      const height = (bytes[at + 5] << 8) | bytes[at + 6];
      const width = (bytes[at + 7] << 8) | bytes[at + 8];
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (marker === 0xda || marker === 0xd9) return null;
    at += 2 + length;
  }
  return null;
}

/** The Visit, if this person can reach it and it is still open. */
async function openVisitFor(db: StaffDb, visitId: string) {
  const visit = await db.visit.findUnique({ where: { id: visitId }, select: { id: true, branchId: true, closedAt: true } });
  if (!visit) return fail("notFound");
  if (visit.closedAt) return fail("visitClosed");
  return { ok: true as const, visit };
}

/** Add one photo, already made smaller on the device, to an open Visit. */
export async function addPhoto(
  photographer: Photographer,
  visitId: string,
  image: Uint8Array,
): Promise<PhotoResult<{ id: string }>> {
  const db = clientFor(photographer);
  if (image.length > MAX_PHOTO_BYTES) return fail("photoTooLarge");
  const size = jpegSize(image);
  if (!size) return fail("photoInvalid");
  if (size.width > MAX_SIDE_ACCEPTED || size.height > MAX_SIDE_ACCEPTED) return fail("photoTooLarge");
  const open = await openVisitFor(db, visitId);
  if (!open.ok) return open;
  const count = await db.visitPhoto.count({ where: { visitId } });
  if (count >= MAX_PHOTOS_PER_VISIT) return fail("tooManyPhotos");
  try {
    const row = await db.visitPhoto.create({
      data: {
        workshopId: photographer.workshopId,
        // The Visit's Branch: a Manager adds photos at any Branch.
        branchId: open.visit.branchId,
        visitId,
        addedByStaffId: photographer.staffId,
        addedByName: photographer.name,
        image: new Uint8Array(image),
        width: size.width,
        height: size.height,
      },
      select: { id: true },
    });
    return { ok: true, id: row.id };
  } catch (error) {
    // Closed, or full, between the check and the write: the database said no.
    if (!isCheckViolation(error)) throw error;
    const now = await openVisitFor(db, visitId);
    return now.ok ? fail("tooManyPhotos") : now;
  }
}

/** Remove a photo from an open Visit: a Mechanic their own, the counter any. */
export async function removePhoto(photographer: Photographer, photoId: string): Promise<PhotoResult> {
  const db = clientFor(photographer);
  const photo = await db.visitPhoto.findUnique({ where: { id: photoId }, select: { id: true, visitId: true, addedByStaffId: true } });
  if (!photo) return fail("notFound");
  if (photographer.role === "MECHANIC" && photo.addedByStaffId !== photographer.staffId) return fail("notYours");
  const open = await openVisitFor(db, photo.visitId);
  if (!open.ok) return open;
  try {
    await db.visitPhoto.delete({ where: { id: photo.id } });
    return { ok: true };
  } catch (error) {
    if (isCheckViolation(error)) return fail("visitClosed");
    throw error;
  }
}

/** A Visit's photos, oldest first, without the images themselves. */
export function listPhotos(db: StaffDb, visitId: string) {
  return db.visitPhoto.findMany({
    where: { visitId },
    orderBy: { createdAt: "asc" },
    select: { id: true, width: true, height: true, addedByStaffId: true, addedByName: true, createdAt: true },
  });
}

export type PhotoSummary = Awaited<ReturnType<typeof listPhotos>>[number];

/** One photo's image, if this person may see it: their Branch, their role. */
export async function photoImage(db: StaffDb, photoId: string) {
  const row = await db.visitPhoto.findUnique({ where: { id: photoId }, select: { image: true } });
  return row?.image ?? null;
}
