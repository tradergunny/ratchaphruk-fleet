import type { DefaultSession } from "next-auth";
import type { Locale, StaffRole } from "@/lib/generated/prisma/enums";
import type { SignInVia } from "@/lib/sign-in";

declare module "next-auth" {
  interface Session {
    user: {
      /** The Staff id: everyone who signs in is Staff, not everyone has a User. */
      id: string;
      staffId: string;
      userId: string | null;
      workshopId: string;
      branchId: string | null;
      role: StaffRole;
      via: SignInVia;
    } & DefaultSession["user"];
  }

  interface User {
    staffId: string;
    userId: string | null;
    workshopId: string;
    branchId: string | null;
    role: StaffRole;
    via: SignInVia;
    tabletId: string | null;
    locale: Locale | null;
  }
}
