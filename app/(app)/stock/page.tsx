import { Boxes, History, PackagePlus, PenLine } from "lucide-react";
import Form from "next/form";
import { getLocale, getTranslations } from "next-intl/server";
import { Fact } from "@/components/blocks/fact";
import { SectionTitle } from "@/components/blocks/section-title";
import { ActionForm, Field } from "@/components/blocks/action-form";
import { EmptyState } from "@/components/blocks/empty-state";
import { isLocale } from "@/i18n/config";
import { formatDate, todayInput } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { tenantContext } from "@/lib/session";
import { countedParts, recentStockEntries, STOCK_KINDS, stockLeft } from "@/lib/stock";
import { INPUT_CLASS } from "@/lib/ui";
import { recordStockAction } from "./actions";

// Parts stock (issue 61): what is left of each counted part at one Branch,
// and recording stock coming in. The Storekeeper sees their own Branch; the
// Manager picks one. What is left is worked out, never typed.
export default async function StockPage({ searchParams }: PageProps<"/stock">) {
  const { session, db } = await tenantContext("stock.record");
  const params = await searchParams;
  const [t, rawLocale] = await Promise.all([getTranslations("stock"), getLocale()]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";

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
  const entries = branch ? await recentStockEntries(db, { branchId: branch.id }) : [];
  const pickBranch = session.branchId == null && branches.length > 1;
  const today = todayInput();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <div className="px-2">
        <h1 className="text-[28px] font-medium tracking-[-0.02em]">{t("title")}</h1>
        <p className="text-muted-foreground">{t("hint")}</p>
      </div>

      {pickBranch && branch && (
        <section className="rounded-card bg-card p-3 shadow-card">
          <Form action="/stock" className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm text-muted-foreground">
              {t("branch")}
              <select name="branch" defaultValue={branch.id} className={`${INPUT_CLASS} h-12 text-base text-foreground`}>
                {branches.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="h-12 rounded-[12px] fill-primary px-5 font-medium hover:brightness-105">
              {t("show")}
            </button>
          </Form>
        </section>
      )}

      {parts.length === 0 || !branch ? (
        <EmptyState
          icon={Boxes}
          title={t("emptyTitle")}
          body={can(session.role, "parts.manage") ? t("emptyManager") : t("emptyStaff")}
        />
      ) : (
        <>
          <section className="rounded-card bg-card p-2 shadow-card" aria-label={t("left")}>
            <p className="px-4 pt-3 pb-1 text-sm text-muted-foreground">
              {t("left")} · {branch.name}
            </p>
            <ul className="divide-y">
              {parts.map((part) => {
                const here = left.get(part.id)?.find((s) => s.branchId === branch.id);
                return (
                  <li key={part.id} className="flex items-baseline gap-3 px-4 py-3">
                    <span className="min-w-0 flex-1 font-medium">{part.name}</span>
                    {here?.started ? (
                      <span
                        className={`text-xl font-semibold tabular-nums ${here.left < 0 ? "text-destructive" : ""}`}
                        data-testid="stock-left"
                      >
                        {t("pieces", { count: here.left })}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">{t("notStarted")}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="rounded-card bg-card px-6 py-5 shadow-card">
            <SectionTitle icon={PackagePlus} title={t("record")} className="mb-3" />
            <ActionForm action={recordStockAction} submitLabel={t("save")}>
              <input type="hidden" name="branchId" value={branch.id} />
              <Field label={t("part")} className="min-w-56">
                <select name="partId" required defaultValue={parts.length === 1 ? parts[0]!.id : ""} className={INPUT_CLASS}>
                  {parts.length > 1 && <option value="" disabled />}
                  {parts.map((part) => (
                    <option key={part.id} value={part.id}>
                      {part.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("kind")} className="min-w-44">
                <select name="kind" required defaultValue="RECEIVED" className={INPUT_CLASS}>
                  {STOCK_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {t(`kinds.${kind}`)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("quantity")} hint={t("quantityHint")} className="max-w-44 min-w-32">
                <input
                  name="quantity"
                  required
                  inputMode="numeric"
                  pattern="-?[0-9]+"
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </Field>
              <Field label={t("day")} className="max-w-44 min-w-36">
                <input type="date" name="day" required defaultValue={today} max={today} className={INPUT_CLASS} />
              </Field>
              <Field label={t("note")} className="min-w-56 flex-1">
                <input name="note" maxLength={200} placeholder={t("notePlaceholder")} className={INPUT_CLASS} />
              </Field>
            </ActionForm>
            <p className="mt-3 text-sm text-muted-foreground">{t("neverDeleted")}</p>
          </section>
        </>
      )}

      {branch && parts.length > 0 && (
        <section className="rounded-card bg-card p-2 shadow-card">
          <SectionTitle icon={History} title={t("recent")} className="px-4 pt-3 pb-1" />
          {entries.length === 0 ? (
            <p className="px-4 pb-3 text-muted-foreground">{t("noEntries")}</p>
          ) : (
            <ul className="divide-y">
              {entries.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3">
                  <span className="w-28 text-sm text-muted-foreground">{formatDate(entry.day, locale, "short")}</span>
                  <span className="min-w-0 flex-1 font-medium">{entry.partName}</span>
                  <span className="text-sm">{t(`kinds.${entry.kind}`)}</span>
                  <span className="w-16 text-right font-semibold tabular-nums">
                    {entry.quantity > 0 && entry.kind !== "OPENING" ? `+${entry.quantity}` : entry.quantity}
                  </span>
                  <span className="flex basis-full flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                    {entry.note && <span>{entry.note}</span>}
                    <Fact icon={PenLine} label={t("by", { name: entry.recordedByName })}>
                      {entry.recordedByName}
                    </Fact>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
