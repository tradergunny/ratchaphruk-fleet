"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "@/auth";

export type PinSignInState = { error?: "wrong" | "locked" };

/**
 * Name and PIN on a Branch's Tablet. Which Tablet this is comes from the
 * browser's cookie inside auth.ts, never from these arguments.
 */
export async function pinSignIn(staffId: string, pin: string): Promise<PinSignInState> {
  try {
    await signIn("pin", { staffId, pin, redirect: false });
  } catch (error) {
    if (error instanceof AuthError) {
      const code = (error as AuthError & { code?: string }).code;
      return { error: code === "pin_locked" ? "locked" : "wrong" };
    }
    throw error;
  }
  redirect("/");
}
