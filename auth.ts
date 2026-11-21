import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { cookies } from "next/headers";
import type { StaffRole } from "@/lib/generated/prisma/enums";
import {
  currentStaff,
  PIN_SESSION_MS,
  signInWithPassword,
  signInWithPin,
  type SignedIn,
  type SignInVia,
} from "@/lib/sign-in";
import { TABLET_COOKIE } from "@/lib/tablet";

// Two ways in (lib/sign-in.ts): email and password for Managers, Clerks and
// Sales; name and PIN on a Branch's Tablet for Mechanics and Storekeepers.
// Everything after sign-in carries workshopId, branchId and role in the
// session and reads data through forStaff().

/** Thrown for a PIN that is locked, so the pad can say so. */
export class PinLockedError extends CredentialsSignin {
  code = "pin_locked";
}

const asUser = (signedIn: SignedIn) => ({ id: signedIn.staffId, ...signedIn });

/** What the session cookie carries. Role and Branch are refreshed on every request. */
type SessionToken = {
  staffId?: string;
  userId?: string | null;
  workshopId?: string;
  branchId?: string | null;
  role?: StaffRole;
  via?: SignInVia;
  tabletId?: string | null;
  pinExpiresAt?: number | null;
};

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      id: "credentials",
      credentials: { email: {}, password: {} },
      async authorize(credentials) {
        const signedIn = await signInWithPassword(
          typeof credentials?.email === "string" ? credentials.email : "",
          typeof credentials?.password === "string" ? credentials.password : "",
        );
        return signedIn ? asUser(signedIn) : null;
      },
    }),
    Credentials({
      id: "pin",
      credentials: { staffId: {}, pin: {} },
      async authorize(credentials) {
        // The Tablet's secret comes from this browser's cookie, never from
        // the form, so a PIN is only ever accepted on a set-up Tablet.
        const tabletToken = (await cookies()).get(TABLET_COOKIE)?.value;
        const result = await signInWithPin(
          tabletToken,
          typeof credentials?.staffId === "string" ? credentials.staffId : "",
          typeof credentials?.pin === "string" ? credentials.pin : "",
        );
        if (result.ok) return asUser(result.signedIn);
        if (result.reason === "locked") throw new PinLockedError();
        return null;
      },
    }),
  ],
  callbacks: {
    async jwt({ token: rawToken, user }) {
      const token = rawToken as typeof rawToken & SessionToken;
      if (user) {
        token.staffId = user.staffId;
        token.userId = user.userId;
        token.workshopId = user.workshopId;
        token.branchId = user.branchId;
        token.role = user.role;
        token.via = user.via;
        token.tabletId = user.tabletId;
        token.pinExpiresAt = user.via === "pin" ? Date.now() + PIN_SESSION_MS : null;
        return token;
      }

      // Every later request: is this person still allowed in, and as what?
      // Returning null signs them out.
      if (!token.staffId || !token.workshopId) return null;
      const via: SignInVia = token.via ?? "password";
      if (via === "pin" && (!token.pinExpiresAt || Date.now() > token.pinExpiresAt)) return null;
      const fresh = await currentStaff({
        workshopId: token.workshopId,
        staffId: token.staffId,
        via,
        tabletId: token.tabletId ?? null,
      });
      if (!fresh) return null;
      token.via = via;
      token.role = fresh.role;
      token.branchId = fresh.branchId;
      token.name = fresh.name;
      return token;
    },
    session({ session, token: rawToken }) {
      const token = rawToken as typeof rawToken & SessionToken;
      session.user.id = token.staffId as string;
      session.user.staffId = token.staffId as string;
      session.user.userId = token.userId ?? null;
      session.user.workshopId = token.workshopId as string;
      session.user.branchId = token.branchId ?? null;
      session.user.role = token.role as StaffRole;
      session.user.via = token.via ?? "password";
      return session;
    },
  },
});
