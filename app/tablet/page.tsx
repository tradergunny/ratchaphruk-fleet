import { TabletSmartphone } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Brand } from "@/components/blocks/brand";
import { LocaleToggle } from "@/components/blocks/locale-toggle";
import { resolveTablet, TABLET_COOKIE, tabletStaff } from "@/lib/tablet";
import { TabletSignIn } from "./tablet-sign-in";

// The Tablet's front page: this Branch's Mechanics and Storekeepers by name.
// It needs no session, and shows no names at all unless this browser holds a
// Tablet's secret (lib/tablet.ts).
export default async function TabletPage() {
  const t = await getTranslations();
  const tablet = await resolveTablet((await cookies()).get(TABLET_COOKIE)?.value);
  const people = tablet ? await tabletStaff(tablet) : [];

  return (
    <div className="bg-shell flex flex-1 flex-col gap-6 px-4 pt-4 pb-6 sm:px-6">
      <header className="flex items-center justify-between gap-3">
        <Brand />
        <LocaleToggle />
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5">
        {!tablet ? (
          <Notice title={t("tablet.notPairedTitle")} body={t("tablet.notPairedBody")} />
        ) : (
          <>
            <div className="px-2">
              <p className="text-muted-foreground">
                {tablet.workshopName} · {tablet.branchName} · {tablet.name}
              </p>
              <h1 className="text-[32px] leading-[1.2] font-medium tracking-[-0.02em]">
                {t("tablet.title")}
              </h1>
            </div>
            {people.length === 0 ? (
              <Notice title={t("tablet.noStaffTitle")} body={t("tablet.noStaffBody")} />
            ) : (
              <TabletSignIn
                people={people.map((person) => ({
                  id: person.id,
                  name: person.name,
                  role: person.role as "MECHANIC" | "STOREKEEPER",
                }))}
              />
            )}
          </>
        )}
      </main>

      <footer className="text-center">
        <Link
          href="/login"
          className="rounded-full px-3 py-2 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {t("tablet.emailSignIn")}
        </Link>
      </footer>
    </div>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <section className="flex flex-1 flex-col items-center justify-center rounded-card bg-card px-6 py-14 text-center shadow-card">
      <span
        aria-hidden
        className="grid size-14 place-items-center rounded-full bg-muted text-muted-foreground"
      >
        <TabletSmartphone className="size-7" strokeWidth={1.5} />
      </span>
      <h1 className="mt-4 text-lg font-semibold text-balance">{title}</h1>
      <p className="mt-1 max-w-[40ch] text-muted-foreground text-pretty">{body}</p>
    </section>
  );
}
