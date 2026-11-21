"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { auth } from "@/auth";
import { forWorkshop } from "@/lib/tenant";
import { isLocale, LOCALE_COOKIE } from "./config";

export async function setLocale(locale: string) {
  if (!isLocale(locale)) return;

  const store = await cookies();
  store.set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });

  // Per-User locale: a signed-in person's choice sticks to their login. A
  // Mechanic or Storekeeper has no login row, so on a Tablet it is the cookie
  // alone. This writes one row, the person's own, so it goes through the
  // Workshop-wide client: no role may otherwise write a User.
  const session = await auth();
  if (session?.user?.userId && session.user.workshopId) {
    await forWorkshop(session.user.workshopId).user.update({
      where: { id: session.user.userId },
      data: { locale },
    });
  }

  revalidatePath("/", "layout");
}
