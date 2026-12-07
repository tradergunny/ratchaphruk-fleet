import { ArrowLeft, ChevronRight, Package } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PlateChip } from "@/components/blocks/plate-chip";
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
      <Shell title={t("title")}>
        <div className="flex flex-wrap items-center gap-3 rounded-[16px] bg-muted px-4 py-3">
          {heading ? (
            <>
              <PlateChip plate={heading.plate} />
              <span className="tabular-nums">{formatVisitNumber(heading.number)}</span>
              <span className="text-lg font-semibold">
                {t("forWork")}: {heading.work}
              </span>
            </>
          ) : (
            <span className="text-lg font-semibold">{t("forWorkshop")}</span>
          )}
        </div>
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
    <Shell title={t("chooseTitle")}>
      <Link
        href="/requisitions/new?for=workshop"
        className="flex min-h-16 items-center gap-3 rounded-[16px] bg-muted px-4 py-3 hover:bg-ground"
      >
        <Package className="size-6 flex-none text-muted-foreground" aria-hidden />
        <span className="flex-1">
          <span className="block text-lg font-semibold">{t("forWorkshop")}</span>
          <span className="block text-sm text-muted-foreground">{t("forWorkshopHint")}</span>
        </span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>

      <h2 className="mt-2 text-lg font-semibold">{t("chooseCar")}</h2>
      {visits.length === 0 ? (
        <p className="text-muted-foreground">{t("noCars")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {visits.map((visit) => {
            const items = work.filter((item) => item.visitId === visit.id);
            return (
              <li key={visit.id} className="rounded-[16px] ring-1 ring-border">
                <div className="flex flex-wrap items-center gap-3 px-4 pt-3">
                  <PlateChip plate={visit.car.plate} />
                  <span className="text-sm text-muted-foreground tabular-nums">{formatVisitNumber(visit.number)}</span>
                  <span className="truncate text-muted-foreground">{visit.symptom}</span>
                </div>
                {items.length === 0 ? (
                  <p className="flex flex-wrap items-center gap-3 px-4 py-3 text-muted-foreground">
                    {t("noWorkYet")}
                    <Link href={`/visits/${visit.id}`} className="font-medium text-primary hover:underline">
                      {t("addWork")}
                    </Link>
                  </p>
                ) : (
                  <ul className="flex flex-col gap-1.5 p-2">
                    {items.map((item) => (
                      <li key={item.id}>
                        <Link
                          href={`/requisitions/new?work=${item.id}`}
                          className="flex min-h-14 items-center gap-3 rounded-[12px] px-3 text-lg hover:bg-muted"
                        >
                          <span className="flex-1">{item.title}</span>
                          <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Form action="/requisitions/new" className="mt-2 flex flex-col gap-2">
        <label htmlFor="req-plate" className="font-medium">
          {t("plateLabel")}
        </label>
        <div className="flex gap-2">
          <input
            id="req-plate"
            name="plate"
            defaultValue={typed}
            placeholder={t("platePlaceholder")}
            autoComplete="off"
            className={`${INPUT_CLASS} h-14 text-lg`}
          />
          <button type="submit" className="h-14 rounded-[14px] fill-primary px-6 text-lg font-medium hover:brightness-105">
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

async function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  const t = await getTranslations("work");
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <section className="flex flex-col gap-4 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            aria-label={t("back")}
            className="grid size-12 flex-none place-items-center rounded-full bg-muted hover:bg-ground"
          >
            <ArrowLeft className="size-6" aria-hidden />
          </Link>
          <h1 className="text-2xl font-semibold">{title}</h1>
        </div>
        {children}
      </section>
    </div>
  );
}
