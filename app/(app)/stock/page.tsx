import { ArrowLeft, Boxes, CircleCheck, History, PackagePlus, PenLine } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { BottomTab, BottomTabs } from "@/components/blocks/bottom-tabs";
import { EmptyState } from "@/components/blocks/empty-state";
import { Fact } from "@/components/blocks/fact";
import { SectionTitle } from "@/components/blocks/section-title";
import { isLocale } from "@/i18n/config";
import { formatDate, todayInput } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { tenantContext } from "@/lib/session";
import { countedParts, recentStockEntries, stockLeft } from "@/lib/stock";
import { cn } from "@/lib/utils";
import { RecordForm } from "./record-form";
import { Shelf, type ShelfRow } from "./shelf";
import { needsAttention, stockLevel } from "./stock-level";

const VIEWS = ["shelf", "history", "record"] as const;
type View = (typeof VIEWS)[number];

// Parts stock (issue 61): what is left of each counted part at one Branch,
// and recording stock coming in. The Storekeeper sees their own Branch; the
// Manager picks one. What is left is worked out, never typed.
//
// The Storekeeper works it on the Branch's Tablet, so it follows One Job Per
// Tablet Screen (DESIGN.md, the parts room): the shelf, the entries, and
// recording are one screen each. No price is read on this page.
export default async function StockPage({ searchParams }: PageProps<"/stock">) {
  const { session, db } = await tenantContext("stock.record");
  const params = await searchParams;
  const [t, rawLocale] = await Promise.all([getTranslations("stock"), getLocale()]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  const view: View = VIEWS.find((name) => name === params.view) ?? "shelf";

  // One after another: the local dev database mixes up simultaneous queries.
  const branches = await db.branch.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
    select: { id: true, name: true, active: true },
  });
  const branch =
    branches.find((b) => b.id === params.branch) ??
    branches.find((b) => b.id === session.branchId) ??
    branches.find((b) => b.active) ??
    branches[0];
  const parts = await countedParts(db);
  const left = await stockLeft(db);
  const entries = branch && view === "history" ? await recentStockEntries(db, { branchId: branch.id }) : [];
  const pickBranch = session.branchId == null && branches.length > 1;

  if (parts.length === 0 || !branch) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-[18px]">
        <h1 className="px-2 font-semibold">{t("title")}</h1>
        <EmptyState
          icon={Boxes}
          title={t("emptyTitle")}
          body={can(session.role, "parts.manage") ? t("emptyManager") : t("emptyStaff")}
        />
      </div>
    );
  }

  // The same page at another screen or Branch. A Storekeeper has one Branch, so theirs is never named.
  const href = (to: View, query: Record<string, string> = {}, branchId = branch.id) => {
    const search = new URLSearchParams({ ...(pickBranch ? { branch: branchId } : {}), ...(to === "shelf" ? {} : { view: to }), ...query });
    return search.size ? `/stock?${search}` : "/stock";
  };
  const rows: ShelfRow[] = parts.map((part) => {
    const here = left.get(part.id)?.find((s) => s.branchId === branch.id);
    return { id: part.id, name: part.name, left: here?.left ?? 0, started: Boolean(here?.started) };
  });

  if (view === "record") {
    const asked = typeof params.part === "string" ? params.part : "";
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
        <div className="flex items-center gap-3">
          <Link
            href={href("shelf")}
            aria-label={t("back")}
            className="grid size-12 flex-none place-items-center rounded-full bg-card shadow-card outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ArrowLeft className="size-6" aria-hidden />
          </Link>
          <h1 className="flex min-w-0 flex-wrap items-baseline gap-x-3">
            <span className="text-2xl font-semibold">{t("record")}</span>
            <span className="text-sm text-muted-foreground">{branch.name}</span>
          </h1>
        </div>
        <RecordForm
          // A row tapped for another part starts the form again.
          key={`${branch.id}-${asked}`}
          branchId={branch.id}
          parts={rows}
          initialPartId={rows.find((row) => row.id === asked)?.id ?? (rows.length === 1 ? rows[0]!.id : "")}
          today={todayInput()}
          doneHref={href("history", { saved: "1" })}
        />
      </div>
    );
  }

  const attention = rows.filter((row) => needsAttention(stockLevel(row))).length;
  // What this person just recorded, said back to them.
  const saved = params.saved === "1" && entries[0]?.recordedByName === session.name ? entries[0] : null;
  const signed = (entry: { quantity: number; kind: string }) =>
    entry.quantity > 0 && entry.kind !== "OPENING" ? `+${entry.quantity}` : String(entry.quantity);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-[18px]">
      {/* What and where, as one quiet line on the ground. */}
      <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2 px-2">
        <h1 className="font-semibold">{t("title")}</h1>
        {pickBranch ? (
          <nav aria-label={t("branch")} className="ml-auto flex flex-wrap gap-1.5">
            {branches.map((option) => (
              <Link
                key={option.id}
                href={href(view, {}, option.id)}
                aria-current={option.id === branch.id ? "page" : undefined}
                className={cn(
                  "flex h-11 items-center rounded-full px-4 text-[15px] font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  option.id === branch.id ? "bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                {option.name}
              </Link>
            ))}
          </nav>
        ) : (
          <span className="text-sm text-muted-foreground">{branch.name}</span>
        )}
      </div>

      {/* The screen's one filled action. */}
      <Link
        href={href("record")}
        className="flex h-16 flex-none items-center justify-center gap-2.5 rounded-[18px] fill-primary text-[19px] font-medium outline-none hover:brightness-105 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <PackagePlus className="size-6" strokeWidth={1.75} aria-hidden />
        {t("record")}
      </Link>

      {view === "shelf" ? (
        <section className="flex flex-col gap-1 rounded-card bg-card px-4 pt-4 pb-2 shadow-card sm:px-5 sm:pt-5" aria-label={t("left")}>
          <SectionTitle icon={Boxes} title={t("left")} count={rows.length} hint={t("hint")} className="px-1" />
          <Shelf rows={rows} recordHref={href("record")} />
        </section>
      ) : (
        <>
          {saved && (
            <p role="status" className="flex items-center gap-2.5 rounded-[18px] bg-ok/10 px-5 py-3.5 font-medium text-ok">
              <CircleCheck className="size-5 flex-none" aria-hidden />
              <span className="tabular-nums">
                {t("savedLine", { part: saved.partName, kind: t(`pick.${saved.kind}`), quantity: signed(saved) })}
              </span>
            </p>
          )}
          <section className="flex flex-col gap-1 rounded-card bg-card px-4 pt-4 pb-2 shadow-card sm:px-5 sm:pt-5">
            <SectionTitle icon={History} title={t("recent")} hint={t("neverDeleted")} className="px-1" />
            {entries.length === 0 ? (
              <p className="px-2 py-6 text-center text-muted-foreground">{t("noEntries")}</p>
            ) : (
              <ul className="divide-y">
                {entries.map((entry) => (
                  <li
                    key={entry.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3.5 px-2 py-3.5 sm:grid-cols-[92px_minmax(0,1fr)_auto]"
                  >
                    <span className="text-sm text-muted-foreground tabular-nums max-sm:col-span-2">
                      {formatDate(entry.day, locale, "short")}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[17px] leading-snug font-medium">{entry.partName}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-3.5 gap-y-0.5 text-sm text-muted-foreground">
                        <span>{[t(`pick.${entry.kind}`), entry.note].filter(Boolean).join(" · ")}</span>
                        <Fact icon={PenLine} label={t("by", { name: entry.recordedByName })}>
                          {entry.recordedByName}
                        </Fact>
                      </span>
                    </span>
                    <span className="text-right text-xl font-semibold tabular-nums">{signed(entry)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <BottomTabs label={t("tabsLabel")} columns={2}>
        <BottomTab href={href("shelf")} active={view === "shelf"} icon={Boxes} label={t("left")} count={attention} waiting />
        <BottomTab href={href("history")} active={view === "history"} icon={History} label={t("tabHistory")} count={0} />
      </BottomTabs>
    </div>
  );
}
