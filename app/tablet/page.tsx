import { ArrowRight, MapPin, Store, Tablet } from "lucide-react";
import { cookies } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Brand } from "@/components/blocks/brand";
import { Fact } from "@/components/blocks/fact";
import { LocaleToggle } from "@/components/blocks/locale-toggle";
import { resolveTablet, TABLET_COOKIE, tabletStaff } from "@/lib/tablet";
import taxi from "../(app)/taxi.svg";
import { TabletSignIn } from "./tablet-sign-in";

// The Tablet's front page: this Branch's Mechanics and Storekeepers by name.
// It needs no session, and shows no names at all unless this browser holds a
// Tablet's secret (lib/tablet.ts). Its look: DESIGN.md, The three ways in.
export default async function TabletPage() {
  const t = await getTranslations();
  const tablet = await resolveTablet((await cookies()).get(TABLET_COOKIE)?.value);
  const people = tablet ? await tabletStaff(tablet) : [];

  return (
    <div className="bg-shell flex flex-1 flex-col px-4 pt-4 sm:px-6">
      <header className="flex items-center justify-between gap-3">
        <Brand />
        <LocaleToggle />
      </header>

      <main className="mx-auto flex w-full max-w-[960px] flex-1 flex-col pt-5">
        {!tablet ? (
          <Notice title={t("tablet.notPairedTitle")} body={t("tablet.notPairedBody")}>
            {/* Not a Tablet yet: signing in with email is the next step, so it is the one filled button. */}
            <Link
              href="/login"
              className="fill-primary mt-6 flex h-14 items-center gap-2 rounded-[16px] px-7 text-[17px] font-medium outline-none hover:brightness-105 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {t("tablet.emailSignIn")}
              <ArrowRight className="size-5" strokeWidth={1.75} aria-hidden />
            </Link>
          </Notice>
        ) : people.length === 0 ? (
          <Notice title={t("tablet.noStaffTitle")} body={t("tablet.noStaffBody")} />
        ) : (
          <TabletSignIn
            people={people.map((person) => ({
              id: person.id,
              name: person.name,
              role: person.role as "MECHANIC" | "STOREKEEPER",
            }))}
          >
            {/* The question, asked the way the counter's home asks for a plate. */}
            <section className="grid items-center gap-x-6 gap-y-2 rounded-card bg-card px-5 py-5 shadow-card sm:grid-cols-[minmax(0,1fr)_minmax(0,300px)] sm:px-9 sm:py-[26px]">
              <div className="min-w-0">
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                  <Fact icon={Store} label={tablet.workshopName} />
                  <Fact icon={MapPin} label={tablet.branchName} />
                  <Fact icon={Tablet} label={tablet.name} />
                </p>
                <h1 className="mt-1.5 text-[28px] leading-[1.15] font-medium tracking-[-0.025em] text-balance sm:text-4xl">
                  {t("tablet.title")}
                </h1>
                <p className="mt-1.5 text-base text-muted-foreground">{t("tablet.thenPin")}</p>
              </div>
              <Image src={taxi} alt="" priority className="hidden h-auto w-full sm:block" />
            </section>
          </TabletSignIn>
        )}
      </main>

      <footer className="py-3 text-center">
        {tablet && (
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center rounded-full px-4 text-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {t("tablet.emailSignIn")}
          </Link>
        )}
      </footer>
    </div>
  );
}

function Notice({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <section className="m-auto flex w-full max-w-[560px] flex-col items-center rounded-card bg-card px-6 pt-9 pb-10 text-center shadow-card sm:px-10">
      <Image src={taxi} alt="" priority className="h-auto w-full max-w-[300px]" />
      <h1 className="mt-4 text-[22px] leading-[1.3] font-semibold text-balance">{title}</h1>
      <p className="mt-1.5 max-w-[38ch] text-base text-muted-foreground text-pretty">{body}</p>
      {children}
    </section>
  );
}
