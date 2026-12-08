import { CircleCheck, FileText, Hourglass, Signature, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AutoRefresh } from "@/components/blocks/auto-refresh";
import { counterRequisitions } from "@/lib/requisitions";
import { tenantContext } from "@/lib/session";
import { cn } from "@/lib/utils";
import { RequisitionCard } from "./requisition-card";

const TABS = ["waiting", "handed", "signed"] as const;
type Tab = (typeof TABS)[number];

// The counter's Parts Requisitions (issue 23), one list at a time (DESIGN.md,
// One List With Tabs): waiting for the parts room, handed over and waiting
// for the Mechanic's signature (both oldest first), or the latest signed.
// The tab says which, its number how many. A Clerk sees their Branch; a
// Manager every Branch, each row naming its Branch. No price.
export default async function RequisitionsPage({ searchParams }: PageProps<"/requisitions">) {
  const { session, db } = await tenantContext("requisition.list");
  const [t, tNav, tPdf] = await Promise.all([
    getTranslations("reqList"),
    getTranslations("nav"),
    getTranslations("pdf"),
  ]);
  const asked = (await searchParams).tab;
  const tab: Tab = TABS.find((name) => name === asked) ?? "waiting";
  const { open, signed } = await counterRequisitions(db);
  const manager = session.branchId == null;
  const branches = manager ? await db.branch.findMany({ select: { id: true, name: true } }) : [];
  const branchName = (id: string) => (manager ? branches.find((branch) => branch.id === id)?.name : undefined);

  const lists = {
    waiting: open.filter((requisition) => requisition.status === "WAITING"),
    handed: open.filter((requisition) => requisition.status === "HANDED_OVER"),
    signed,
  };
  const shown = lists[tab];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <AutoRefresh />
      <section className="flex flex-col gap-2 rounded-card bg-card p-4 shadow-card sm:p-5">
        <h1 className="sr-only">{tNav("requisitions")}</h1>
        <nav aria-label={t("tabsLabel")} className="grid grid-cols-3 gap-1 rounded-full bg-muted p-1 sm:self-start">
          <TabLink tab="waiting" active={tab} icon={Hourglass} label={t("tabWaiting")} count={lists.waiting.length} />
          <TabLink tab="handed" active={tab} icon={Signature} label={t("tabHanded")} count={lists.handed.length} />
          <TabLink tab="signed" active={tab} icon={CircleCheck} label={t("tabSigned")} />
        </nav>
        {shown.length === 0 ? (
          <p className="px-2 py-6 text-center text-muted-foreground">{t(`empty.${tab}`)}</p>
        ) : (
          <ul className="divide-y">
            {shown.map((requisition) => (
              <li key={requisition.id}>
                <RequisitionCard
                  requisition={requisition}
                  showWho
                  showDate
                  hideStatus
                  branchName={branchName(requisition.branchId)}
                  trailing={
                    tab === "signed" && (
                      <a
                        href={`/requisitions/${requisition.id}/pdf`}
                        target="_blank"
                        rel="noopener"
                        aria-label={tPdf("open")}
                        className="flex h-11 flex-none items-center gap-1.5 rounded-full bg-muted px-4 text-sm font-medium outline-none hover:bg-border focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        <FileText className="size-4" strokeWidth={1.75} aria-hidden />
                        {t("pdf")}
                      </a>
                    )
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** One list's tab. The selected one is Blue Soft; a number still waiting is in the waiting colour. */
function TabLink({
  tab,
  active,
  icon: Icon,
  label,
  count,
}: {
  tab: Tab;
  active: Tab;
  icon: LucideIcon;
  label: string;
  count?: number;
}) {
  const on = tab === active;
  return (
    <Link
      href={tab === "waiting" ? "/requisitions" : `/requisitions?tab=${tab}`}
      aria-current={on ? "page" : undefined}
      className={cn(
        "flex h-11 items-center justify-center gap-2 rounded-full px-3 font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:px-5",
        on ? "bg-primary-soft text-primary-lo" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <Icon className="size-[18px] flex-none max-sm:hidden" strokeWidth={1.75} aria-hidden />
      {label}
      {count != null && count > 0 && (
        <span className="rounded-full bg-warn/10 px-2 text-sm font-semibold text-warn tabular-nums">{count}</span>
      )}
    </Link>
  );
}
