import { Package, PackagePlus, Pencil, Search } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SectionTitle } from "@/components/blocks/section-title";
import { ActionForm, Field } from "@/components/blocks/action-form";
import { EmptyState } from "@/components/blocks/empty-state";
import { formatBaht, satangToBahtInput } from "@/lib/money";
import { findParts, PART_SEARCH_LIMIT } from "@/lib/parts";
import { can } from "@/lib/permissions";
import { tenantContext } from "@/lib/session";
import { stockLeft, type BranchStock } from "@/lib/stock";
import { INPUT_CLASS } from "@/lib/ui";
import { addPartAction, setCountedAction, updatePartAction } from "./actions";

// The Parts List with its prices (issue 16), for the counter and the
// Manager; the Manager also adds parts and changes them. The Mechanic picks
// from the same list without prices, when requesting parts (issue 17).
// A part whose stock is counted shows what is left at each Branch the
// person can see (issue 61); only the Manager chooses which are counted.
export default async function PartsPage({ searchParams }: PageProps<"/parts">) {
  const { session, db } = await tenantContext("parts.view");
  const raw = (await searchParams).q;
  const q = typeof raw === "string" ? raw.trim() : "";
  const t = await getTranslations("parts");
  const parts = await findParts(db, q);
  const canManage = can(session.role, "parts.manage");
  const canRecord = can(session.role, "stock.record");
  // One after another: the local dev database mixes up simultaneous queries.
  const stock = await stockLeft(db, { partIds: parts.filter((part) => part.counted).map((part) => part.id) });
  const branches = await db.branch.findMany({ select: { id: true, name: true } });
  const branchName = new Map(branches.map((b) => [b.id, b.name]));

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <div className="px-2">
        <h1 className="text-[28px] font-medium tracking-[-0.02em]">{t("title")}</h1>
        <p className="text-muted-foreground">{t("hint")}</p>
      </div>

      <section className="rounded-card bg-card p-3 shadow-card">
        <Form action="/parts" role="search" className="flex gap-2">
          <label className="sr-only" htmlFor="parts-q">
            {t("search")}
          </label>
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              id="parts-q"
              name="q"
              defaultValue={q}
              placeholder={t("searchPlaceholder")}
              autoComplete="off"
              className={`${INPUT_CLASS} h-12 pl-11 text-base sm:text-lg`}
            />
          </div>
          <button type="submit" className="h-12 rounded-[12px] fill-primary px-5 font-medium hover:brightness-105">
            {t("find")}
          </button>
        </Form>
      </section>

      {parts.length === 0 ? (
        q ? (
          <p className="px-2 text-muted-foreground" role="status">
            {t("noMatch", { q })}
          </p>
        ) : (
          <EmptyState icon={Package} title={t("emptyTitle")} body={t("emptyBody")} />
        )
      ) : (
        <section className="rounded-card bg-card p-2 shadow-card">
          <p className="px-4 pt-3 pb-1 text-sm text-muted-foreground" role="status">
            {parts.length >= PART_SEARCH_LIMIT
              ? t("tooMany", { count: PART_SEARCH_LIMIT })
              : t("count", { count: parts.length })}
          </p>
          <ul className="divide-y">
            {parts.map((part) => (
              <li key={`${part.id}-${part.name}-${part.priceSatang}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                <span className="min-w-0 flex-1 font-medium">{part.name}</span>
                <span className="tabular-nums">{formatBaht(part.priceSatang)}</span>
                {part.counted && (
                  <div className="order-last basis-full">
                    <StockLine stock={stock.get(part.id) ?? []} branchName={branchName} canRecord={canRecord} t={t} />
                  </div>
                )}
                {canManage && (
                  <details className="group open:order-last open:basis-full open:rounded-[12px] open:bg-muted open:px-3 open:pb-3">
                    <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-sm font-medium text-primary marker:hidden hover:bg-ground group-open:-ml-3 group-open:bg-transparent [&::-webkit-details-marker]:hidden">
                      <Pencil className="size-3.5" strokeWidth={1.75} aria-hidden />
                      {t("edit")}
                    </summary>
                    <ActionForm action={updatePartAction} submitLabel={t("save")} className="mt-2">
                      <input type="hidden" name="partId" value={part.id} />
                      <PartFields name={part.name} price={satangToBahtInput(part.priceSatang)} t={t} />
                    </ActionForm>
                    <ActionForm
                      action={setCountedAction}
                      submitLabel={part.counted ? t("countOff") : t("countOn")}
                      variant="outline"
                      className="mt-3"
                    >
                      <input type="hidden" name="partId" value={part.id} />
                      <input type="hidden" name="counted" value={part.counted ? "0" : "1"} />
                      <p className="basis-full text-sm text-muted-foreground">{t("countHint")}</p>
                    </ActionForm>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {canManage && (
        <section className="rounded-card bg-card px-6 py-5 shadow-card">
          <SectionTitle icon={PackagePlus} title={t("add")} className="mb-3" />
          <ActionForm action={addPartAction} submitLabel={t("add")}>
            <PartFields t={t} />
          </ActionForm>
        </section>
      )}
    </div>
  );
}

/** What is left of a counted part: one figure per Branch the person can see. */
function StockLine({
  stock,
  branchName,
  canRecord,
  t,
}: {
  stock: BranchStock[];
  branchName: Map<string, string>;
  canRecord: boolean;
  t: Awaited<ReturnType<typeof getTranslations<"parts">>>;
}) {
  const one = stock.length === 1;
  return (
    <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
      <span className="rounded-full bg-muted px-2 py-0.5 font-medium">{t("left")}</span>
      {stock.map((s) => {
        const figure = s.started ? (
          <span className={s.left < 0 ? "font-semibold text-destructive tabular-nums" : "font-semibold tabular-nums"}>
            {s.left}
          </span>
        ) : (
          <span className="text-muted-foreground">{t("notStarted")}</span>
        );
        return (
          <span key={s.branchId}>
            {one ? null : <span className="text-muted-foreground">{branchName.get(s.branchId)} </span>}
            {figure}
          </span>
        );
      })}
      {canRecord && (
        <Link href="/stock" className="font-medium text-primary hover:underline">
          {t("stockLink")}
        </Link>
      )}
    </p>
  );
}

function PartFields({
  name,
  price,
  t,
}: {
  name?: string;
  price?: string;
  t: Awaited<ReturnType<typeof getTranslations<"parts">>>;
}) {
  return (
    <>
      <Field label={t("name")} className="min-w-56">
        <input
          name="name"
          required
          maxLength={120}
          defaultValue={name}
          placeholder={t("namePlaceholder")}
          className={INPUT_CLASS}
        />
      </Field>
      <Field label={t("price")} className="max-w-40 min-w-32">
        <input
          name="price"
          required
          inputMode="decimal"
          defaultValue={price}
          placeholder={t("pricePlaceholder")}
          className={`${INPUT_CLASS} tabular-nums`}
        />
      </Field>
    </>
  );
}
