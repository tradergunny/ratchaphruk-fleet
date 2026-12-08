import { CarFront, ChevronLeft, ChevronRight, CircleCheck, Coins, Download, FileSpreadsheet, Hourglass, LogIn, Package, Wrench, type LucideIcon } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Fact } from "@/components/blocks/fact";
import { SectionTitle } from "@/components/blocks/section-title";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale } from "@/i18n/config";
import { formatDate, formatTime, formatWeekday, parseDateInput, todayInput } from "@/lib/dates";
import { formatBaht } from "@/lib/money";
import { exportRange, MAX_EXPORT_DAYS } from "@/lib/office";
import { dailyOverview, overviewBranches, type PartGroup } from "@/lib/overview";
import { actorOf, tenantContext } from "@/lib/session";
import { INPUT_CLASS } from "@/lib/ui";
import { formatVisitNumber } from "@/lib/visit-number";
import { RequisitionCard } from "../requisitions/requisition-card";

const DAY_MS = 24 * 60 * 60 * 1000;
const shift = (day: string, days: number) =>
  new Date(parseDateInput(day)!.getTime() + days * DAY_MS).toISOString().slice(0, 10);

// The Manager's Daily Overview (issue 20): one day at one Branch, read on a
// phone instead of the Excel file staff type by hand. Only parts signed for
// are counted, at their Parts List price.
export default async function OverviewPage({ searchParams }: PageProps<"/overview">) {
  const { session } = await tenantContext("overview.view");
  const params = await searchParams;
  const actor = actorOf(session);
  const [t, rawLocale] = await Promise.all([getTranslations("overview"), getLocale()]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";

  const branches = await overviewBranches(actor);
  const today = todayInput();
  const asked = typeof params.date === "string" && parseDateInput(params.date) ? params.date : today;
  const day = asked > today ? today : asked;
  const branch = branches.find((b) => b.id === params.branch) ?? branches.find((b) => b.active) ?? branches[0];
  if (!branch) {
    return <p className="px-2 text-muted-foreground">{t("noBranches")}</p>;
  }
  const overview = (await dailyOverview(actor, branch.id, day))!;
  const dayDate = parseDateInput(day)!;
  const link = (date: string) => `/overview?branch=${branch.id}&date=${date}`;
  // The parts file's range opens on the day shown, today unless another was chosen.
  const asDate = (value: unknown) => (typeof value === "string" && parseDateInput(value) ? value : day);
  const fileFrom = asDate(params.from);
  const fileTo = asDate(params.to);
  const fileBranch =
    params.partsBranch === "all" || branches.some((b) => b.id === params.partsBranch)
      ? (params.partsBranch as string)
      : branch.id;
  const fileInvalid = params.partsInvalid === "1" || !exportRange(fileFrom, fileTo);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <div className="px-2">
        <h1 className="text-[28px] font-medium tracking-[-0.02em]">{t("title")}</h1>
        <p className="text-muted-foreground">
          {formatWeekday(dayDate, locale)} · {formatDate(dayDate, locale)} · {branch.name}
        </p>
      </div>

      <section className="flex flex-col gap-3 rounded-card bg-card p-3 shadow-card">
        <Form action="/overview" className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm text-muted-foreground">
            {t("branch")}
            <select name="branch" defaultValue={branch.id} className={`${INPUT_CLASS} h-12 text-base text-foreground`}>
              {branches.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                  {option.active ? "" : ` (${t("closed")})`}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm text-muted-foreground">
            {t("day")}
            <input
              type="date"
              name="date"
              defaultValue={day}
              max={today}
              className={`${INPUT_CLASS} h-12 text-base text-foreground`}
            />
          </label>
          <button type="submit" className="h-12 rounded-[12px] fill-primary px-5 font-medium hover:brightness-105">
            {t("show")}
          </button>
        </Form>
        <div className="flex items-center gap-2">
          <Link
            href={link(shift(day, -1))}
            className="flex h-11 items-center gap-1 rounded-full bg-muted px-4 font-medium hover:bg-border"
          >
            <ChevronLeft className="size-5" aria-hidden />
            {t("previousDay")}
          </Link>
          {day < today && (
            <>
              <Link
                href={link(shift(day, 1))}
                className="flex h-11 items-center gap-1 rounded-full bg-muted px-4 font-medium hover:bg-border"
              >
                {t("nextDay")}
                <ChevronRight className="size-5" aria-hidden />
              </Link>
              <Link href={link(today)} className="ml-auto font-medium text-primary hover:underline">
                {t("today")}
              </Link>
            </>
          )}
        </div>
      </section>

      <dl className="grid grid-cols-2 gap-3">
        <Tile icon={LogIn} label={t("carsIn")} value={String(overview.carsIn.length)} />
        <Tile icon={CircleCheck} label={t("carsDone")} value={String(overview.carsDone.length)} />
        <Tile
          icon={Coins}
          label={t("partsCost")}
          value={formatBaht(overview.totalSatang)}
          note={overview.unpriced ? t("unpricedNote", { count: overview.unpriced }) : undefined}
        />
        <Tile icon={Hourglass} label={t("waiting")} value={String(overview.waiting.length)} />
      </dl>

      <Section icon={FileSpreadsheet} title={t("fileTitle")} hint={t("fileHint")}>
        {/* Keyed so its choices follow the Overview when it moves to another Branch or day:
            an uncontrolled field keeps its first defaultValue otherwise. */}
        <form
          key={`${fileBranch}|${fileFrom}|${fileTo}`}
          action="/overview/parts"
          method="get"
          className="flex flex-wrap items-end gap-2 pt-3"
        >
          <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm text-muted-foreground">
            {t("branch")}
            <select name="branch" defaultValue={fileBranch} className={`${INPUT_CLASS} h-12 text-base text-foreground`}>
              {branches.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                  {option.active ? "" : ` (${t("closed")})`}
                </option>
              ))}
              <option value="all">{t("allBranches")}</option>
            </select>
          </label>
          <label className="flex min-w-36 flex-1 flex-col gap-1 text-sm text-muted-foreground">
            {t("from")}
            <input type="date" name="from" defaultValue={fileFrom} max={today} required className={`${INPUT_CLASS} h-12 text-base text-foreground`} />
          </label>
          <label className="flex min-w-36 flex-1 flex-col gap-1 text-sm text-muted-foreground">
            {t("to")}
            <input type="date" name="to" defaultValue={fileTo} max={today} required className={`${INPUT_CLASS} h-12 text-base text-foreground`} />
          </label>
          <button
            type="submit"
            className="flex h-12 items-center gap-2 rounded-[12px] fill-primary px-5 font-medium hover:brightness-105"
          >
            <Download className="size-5" aria-hidden />
            {t("download")}
          </button>
        </form>
        {fileInvalid && (
          <p role="alert" className="pt-2 text-sm text-bad">
            {t("invalidRange", { days: MAX_EXPORT_DAYS })}
          </p>
        )}
      </Section>

      <Section icon={Package} title={t("partsTitle")} hint={t("partsHint")}>
        {overview.parts.length === 0 ? (
          <Empty>{t("noParts")}</Empty>
        ) : (
          <>
            <ul className="divide-y">
              {overview.parts.map((row, index) => (
                <li key={`${row.requisitionId}-${index}`} className="flex flex-col gap-1 py-3">
                  <div className="flex items-baseline gap-3">
                    <span className="min-w-0 flex-1 font-medium">
                      {row.partName} <span className="tabular-nums">× {row.quantity}</span>
                    </span>
                    <span className="tabular-nums">
                      {row.totalSatang == null ? t("noPrice") : formatBaht(row.totalSatang)}
                    </span>
                  </div>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                    {row.plate ? <PlateChip plate={row.plate} /> : <span>{t("workshopUse")}</span>}
                    {row.visitNumber != null && <span className="tabular-nums">{formatVisitNumber(row.visitNumber)}</span>}
                    {row.workTitle && <span>{row.workTitle}</span>}
                    <Fact icon={Wrench} label={row.mechanicName} />
                  </p>
                </li>
              ))}
            </ul>
            <Total label={t("total")} satang={overview.totalSatang} />
          </>
        )}
      </Section>

      {overview.parts.length > 0 && (
        <>
          <Section icon={CarFront} title={t("byCar")}>
            <GroupList groups={overview.byCar} plates workshopLabel={t("workshopUse")} t={t} />
          </Section>
          <Section icon={Wrench} title={t("byMechanic")}>
            <GroupList groups={overview.byMechanic} workshopLabel="" t={t} />
          </Section>
        </>
      )}

      <Section icon={LogIn} title={t("carsInTitle")}>
        {overview.carsIn.length === 0 ? (
          <Empty>{t("noCarsIn")}</Empty>
        ) : (
          <ul className="divide-y">
            {overview.carsIn.map((visit) => (
              <li key={visit.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                <PlateChip plate={visit.car.plate} />
                <span className="text-sm text-muted-foreground tabular-nums">{formatVisitNumber(visit.number)}</span>
                <span className="min-w-0 flex-1 truncate">{visit.symptom}</span>
                <span className="text-sm text-muted-foreground tabular-nums">{formatTime(visit.openedAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section icon={CircleCheck} title={t("carsDoneTitle")}>
        {overview.carsDone.length === 0 ? (
          <Empty>{t("noCarsDone")}</Empty>
        ) : (
          <ul className="divide-y">
            {overview.carsDone.map((visit) => (
              <li key={visit.id} className="flex items-center gap-3 py-3">
                <PlateChip plate={visit.car.plate} />
                <span className="text-sm text-muted-foreground tabular-nums">{formatVisitNumber(visit.number)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section icon={Hourglass} title={t("waitingTitle")} hint={t("waitingHint")}>
        {overview.waiting.length === 0 ? (
          <Empty>{t("noWaiting")}</Empty>
        ) : (
          <ul className="divide-y">
            {overview.waiting.map((requisition) => (
              <li key={requisition.id}>
                <RequisitionCard requisition={requisition} showWho />
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

function Tile({ icon: Icon, label, value, note }: { icon: LucideIcon; label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-card bg-card px-4 py-3 shadow-card">
      <dt className="flex items-center gap-2 text-sm text-muted-foreground">
        <span aria-hidden className="grid size-7 flex-none place-items-center rounded-full bg-primary-soft text-primary">
          <Icon className="size-4" strokeWidth={1.75} />
        </span>
        {label}
      </dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
      {note && <dd className="text-xs text-muted-foreground">{note}</dd>}
    </div>
  );
}

function Section({ icon, title, hint, children }: { icon: LucideIcon; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-card bg-card px-5 py-4 shadow-card">
      <SectionTitle icon={icon} title={title} hint={hint} />
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-3 text-muted-foreground">{children}</p>;
}

function Total({ label, satang }: { label: string; satang: number }) {
  return (
    <p className="flex items-baseline justify-between border-t pt-3 font-semibold">
      <span>{label}</span>
      <span className="tabular-nums">{formatBaht(satang)}</span>
    </p>
  );
}

function GroupList({
  groups,
  plates = false,
  workshopLabel,
  t,
}: {
  groups: PartGroup[];
  plates?: boolean;
  workshopLabel: string;
  t: Awaited<ReturnType<typeof getTranslations<"overview">>>;
}) {
  return (
    <ul className="divide-y">
      {groups.map((group) => (
        <li key={group.key} className="flex items-center gap-3 py-3">
          <span className="min-w-0 flex-1">
            {plates && group.label ? <PlateChip plate={group.label} /> : (group.label || workshopLabel)}
          </span>
          <span className="text-sm text-muted-foreground tabular-nums">{t("pieces", { count: group.quantity })}</span>
          <span className="w-28 text-right tabular-nums">
            {formatBaht(group.totalSatang)}
            {group.unpriced > 0 && <span className="block text-xs text-muted-foreground">{t("plusUnpriced", { count: group.unpriced })}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
