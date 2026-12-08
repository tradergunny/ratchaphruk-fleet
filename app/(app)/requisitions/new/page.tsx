import { ArrowLeft, CarFront, ChevronRight, Package } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PlateChip } from "@/components/blocks/plate-chip";
import { SectionTitle } from "@/components/blocks/section-title";
import { splitPlate } from "@/lib/normalize";
import { carForRequisition } from "@/lib/requisitions";
import { tenantContext } from "@/lib/session";
import { INPUT_CLASS } from "@/lib/ui";
import { formatVisitNumber } from "@/lib/visit-number";
import { listOpenVisits } from "@/lib/visits";
import { RequisitionForm } from "./requisition-form";

// A Mechanic asks the parts room for parts (issue 17). Without a choice yet,
// the page asks what the parts are for: a piece of work on a car in this
// Branch's workshop, or the workshop itself. A car not checked in is sent to
// the counter first. No price appears on this page.
export default async function NewRequisitionPage({ searchParams }: PageProps<"/requisitions/new">) {
  const { session, db } = await tenantContext("requisition.create");
  const params = await searchParams;
  const t = await getTranslations("req");
  const workId = typeof params.work === "string" ? params.work : null;
  const forWorkshop = params.for === "workshop";

  if (workId || forWorkshop) {
    let heading: { plate: string; number: number; work: string } | null = null;
    if (workId) {
      const item = await db.workItem.findUnique({ where: { id: workId }, select: { title: true, visitId: true } });
      if (!item) notFound();
      const visit = await db.visit.findUnique({
        where: { id: item.visitId },
        select: { number: true, closedAt: true, car: { select: { plate: true } } },
      });
      if (!visit || visit.closedAt) notFound();
      heading = { plate: visit.car.plate, number: visit.number, work: item.title };
    }
    // Names only: the Parts List's price never reaches a Mechanic (lib/access.ts).
    const parts = await db.part.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
    return (
      <Shell
        title={
          heading ? (
            <>
              <PlateChip plate={heading.plate} size="xl" />
              <span className="text-xl font-semibold">{heading.work}</span>
              <span className="text-sm font-normal text-muted-foreground tabular-nums">
                {formatVisitNumber(heading.number)}
              </span>
            </>
          ) : (
            <span className="text-2xl font-semibold">{t("forWorkshop")}</span>
          )
        }
      >
        <RequisitionForm workItemId={workId} parts={parts} />
      </Shell>
    );
  }

  // Choosing what the parts are for. One after another: the local dev
  // database mixes up simultaneous queries.
  const visits = await listOpenVisits(db);
  const work = visits.length
    ? await db.workItem.findMany({
        where: { visitId: { in: visits.map((visit) => visit.id) } },
        orderBy: { createdAt: "asc" },
        select: { id: true, visitId: true, title: true },
      })
    : [];
  const typed = typeof params.plate === "string" ? params.plate : "";
  const checked = typed ? await carForRequisition(db, session.workshopId, typed) : null;

  return (
    <Shell title={<span className="text-2xl font-semibold">{t("chooseTitle")}</span>}>
      {/* One white card per choice: work on a car here, or the workshop itself. */}
      <section className="flex flex-col gap-2 rounded-card bg-card p-4 shadow-card sm:p-5">
        <SectionTitle icon={CarFront} title={t("chooseCar")} />
        {visits.length === 0 ? (
          <p className="px-1 text-muted-foreground">{t("noCars")}</p>
        ) : (
          <ul className="divide-y">
            {visits.flatMap((visit) => {
              const items = work.filter((item) => item.visitId === visit.id);
              if (items.length === 0) {
                return [
                  <li key={visit.id} className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-1 px-2 py-2">
                    <PlateChip plate={visit.car.plate} />
                    <span className="min-w-0 flex-1 text-muted-foreground">{t("noWorkYet")}</span>
                    <Link href={`/visits/${visit.id}`} className="font-medium text-primary hover:underline">
                      {t("addWork")}
                    </Link>
                  </li>,
                ];
              }
              return items.map((item) => (
                <li key={item.id}>
                  <Link
                    href={`/requisitions/new?work=${item.id}`}
                    className="flex min-h-16 items-center gap-4 rounded-[14px] px-2 py-2 outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <PlateChip plate={visit.car.plate} />
                    <span className="min-w-0 flex-1 text-lg font-semibold">{item.title}</span>
                    <ChevronRight className="size-5 flex-none text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ));
            })}
          </ul>
        )}
      </section>

      <Link
        href="/requisitions/new?for=workshop"
        className="flex items-center gap-3 rounded-card bg-card p-4 shadow-card outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-5"
      >
        <span aria-hidden className="grid size-9 flex-none place-items-center rounded-full bg-primary-soft text-primary">
          <Package className="size-[18px]" strokeWidth={1.75} />
        </span>
        <span className="flex-1 text-lg font-semibold">{t("forWorkshop")}</span>
        <ChevronRight className="size-5 flex-none text-muted-foreground" aria-hidden />
      </Link>

      {/* Not a job of its own: a quiet line on the ground for a car that is not listed. */}
      <Form action="/requisitions/new" className="flex flex-col gap-2 px-1">
        <label htmlFor="req-plate" className="text-muted-foreground">
          {t("plateLabel")}
        </label>
        <div className="flex gap-2">
          <input
            id="req-plate"
            name="plate"
            defaultValue={typed}
            placeholder={t("platePlaceholder")}
            autoComplete="off"
            className={`${INPUT_CLASS} h-14 bg-card text-lg`}
          />
          <button
            type="submit"
            className="h-14 rounded-[14px] bg-card px-6 text-lg font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {t("check")}
          </button>
        </div>
      </Form>
      {checked && (
        <p role="alert" className="rounded-[14px] bg-warn/10 px-4 py-3 text-lg">
          {checked.state === "unknown"
            ? t("unknownCar", { plate: spaced(checked.plate) })
            : checked.state === "notCheckedIn"
              ? t("notCheckedIn", { plate: spaced(checked.plate) })
              : checked.state === "otherBranch"
                ? t("otherBranch", { plate: spaced(checked.plate), branch: checked.branchName })
                : t("openHere", { plate: spaced(checked.plate) })}
        </p>
      )}
    </Shell>
  );
}

/** A plate as painted, with a space before its number ("ทก1202" → "ทก 1202"). */
function spaced(plate: string) {
  const { prefix, number } = splitPlate(plate);
  return prefix ? `${prefix} ${number}` : number;
}

/** The page's subject as one quiet line on the ground, then its cards (DESIGN.md, One Job Per Tablet Screen). */
async function Shell({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  const t = await getTranslations("work");
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <div className="flex items-center gap-3">
        <Link
          href="/"
          aria-label={t("back")}
          className="grid size-12 flex-none place-items-center rounded-full bg-card shadow-card hover:bg-muted"
        >
          <ArrowLeft className="size-6" aria-hidden />
        </Link>
        <h1 className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">{title}</h1>
      </div>
      {children}
    </div>
  );
}
