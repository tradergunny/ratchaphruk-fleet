import { LogOut } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { logout } from "@/app/login/actions";
import { Brand } from "@/components/blocks/brand";
import { LocaleToggle } from "@/components/blocks/locale-toggle";
import { MainNav } from "@/components/blocks/main-nav";
import { UserChip } from "@/components/blocks/user-chip";
import { requireSession } from "@/lib/session";

// The signed-in shell, after the mockup: brand on the left, the pill nav in
// the middle, who is signed in on the right, all on the grey ground.
export default async function AppLayout({ children, sheet }: LayoutProps<"/">) {
  const session = await requireSession();
  const t = await getTranslations();
  const onTablet = session.via === "pin";

  return (
    <div className="bg-shell flex flex-1 flex-col gap-[18px] px-4 pt-4 pb-5 sm:px-6">
      <header className="no-print grid grid-cols-[1fr_auto] items-center gap-2.5 lg:grid-cols-[1fr_auto_1fr]">
        <Link href="/" className="justify-self-start rounded-full">
          <Brand />
        </Link>
        <div className="col-span-full row-start-2 max-w-full justify-self-center lg:col-span-1 lg:row-start-auto">
          {/* The nav reads the address (where a car's page was opened from). */}
          <Suspense>
            <MainNav role={session.role} />
          </Suspense>
        </div>
        <div className="flex items-center gap-2.5 justify-self-end">
          {onTablet ? (
            // On a shared Tablet the way out is one tap, in plain sight: the
            // next person must be in within a few seconds.
            <>
              <span className="hidden text-right leading-tight sm:block">
                <span className="block text-sm font-semibold">{session.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {t(`roles.${session.role}`)}
                </span>
              </span>
              <form action={logout}>
                <button
                  type="submit"
                  className="flex h-12 items-center gap-2 rounded-full bg-foreground px-5 font-medium text-background outline-none hover:bg-foreground/85 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <LogOut className="size-5" aria-hidden />
                  {t("auth.signOut")}
                </button>
              </form>
            </>
          ) : (
            <>
              <LocaleToggle />
              <UserChip name={session.name} role={session.role} />
            </>
          )}
        </div>
      </header>
      <main className="flex flex-1 flex-col">{children}</main>
      {/* A Visit opened from another page, as a side sheet over it (app/(app)/@sheet). */}
      {sheet}
      {process.env.DEMO_DATA === "1" && (
        <p className="no-print self-center rounded-full bg-foreground/80 px-3.5 py-1 text-xs text-background">
          {t("common.demoData")}
        </p>
      )}
    </div>
  );
}
