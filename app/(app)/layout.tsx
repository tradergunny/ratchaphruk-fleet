import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Brand } from "@/components/blocks/brand";
import { LocaleToggle } from "@/components/blocks/locale-toggle";
import { MainNav } from "@/components/blocks/main-nav";
import { UserChip } from "@/components/blocks/user-chip";
import { requireSession } from "@/lib/session";

// The signed-in shell, after the mockup: brand on the left, the pill nav in
// the middle, who is signed in on the right, all on the grey ground.
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const session = await requireSession();
  const t = await getTranslations("common");

  return (
    <div className="bg-shell flex flex-1 flex-col gap-[18px] px-4 pt-4 pb-5 sm:px-6">
      <header className="no-print grid grid-cols-[1fr_auto] items-center gap-2.5 lg:grid-cols-[1fr_auto_1fr]">
        <Link href="/" className="justify-self-start rounded-full">
          <Brand />
        </Link>
        <div className="col-span-full row-start-2 justify-self-center lg:col-span-1 lg:row-start-auto">
          <MainNav />
        </div>
        <div className="flex items-center gap-2.5 justify-self-end">
          <LocaleToggle />
          <UserChip name={session.name} role={session.role} />
        </div>
      </header>
      <main className="flex flex-1 flex-col">{children}</main>
      {process.env.DEMO_DATA === "1" && (
        <p className="no-print self-center rounded-full bg-foreground/80 px-3.5 py-1 text-xs text-background">
          {t("demoData")}
        </p>
      )}
    </div>
  );
}
