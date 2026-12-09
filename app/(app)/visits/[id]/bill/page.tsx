import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PlateChip } from "@/components/blocks/plate-chip";
import { PrintButton } from "@/components/blocks/print-button";
import { formatDate } from "@/lib/dates";
import { formatBaht } from "@/lib/money";
import { splitPlate } from "@/lib/normalize";
import { repairBill } from "@/lib/repair-bill";
import { actorOf, tenantContext } from "@/lib/session";
import { cn } from "@/lib/utils";
import { formatVisitNumber } from "@/lib/visit-number";

// On paper there is black and two greys that survive a cheap printer: one for
// secondary words, one for the rules between pieces of work.
const SECOND = "text-[#4b4b4f]";
const RULE = "border-[#c8c8cc]";
const HEAD = "border-y border-black py-2 text-[13px] font-normal whitespace-nowrap";

// The Repair Bill (issue 24; DESIGN.md, the Repair Bill): the statement that
// closes a Visit, in Thai, for the driver. It states a cost, never a payment,
// and totals only what the Contract Holder owes. On screen it is the sheet of
// paper it will become: A4 at 96dpi with the print's 14mm margins, so what the
// Clerk reads is what the driver gets. Printed with the browser's own dialog
// (the print rules in globals.css keep only .print-doc on paper).
export default async function RepairBillPage({ params }: PageProps<"/visits/[id]/bill">) {
  const { session } = await tenantContext("bill.print");
  const { id } = await params;
  const bill = await repairBill(actorOf(session), id);
  if (!bill) notFound();

  // The document is always in Thai, for the driver, whatever language the
  // person printing it reads the app in. The bar around it follows theirs.
  const t = await getTranslations({ locale: "th", namespace: "bill" });
  const tUi = await getTranslations("bill");
  const locale = "th";
  const plate = splitPlate(bill.plate);
  const number = formatVisitNumber(bill.number);
  const coop = (payer: string) => payer === "COOPERATIVE";

  return (
    <div className="mx-auto flex w-full max-w-[794px] flex-col gap-4">
      <div className="no-print flex flex-col gap-2">
        <Link
          href={`/visits/${id}`}
          className="flex min-h-11 w-fit items-center gap-1.5 text-[15px] font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-[18px]" aria-hidden />
          {tUi("back", { number })}
        </Link>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <h1 className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[28px] leading-[1.15] font-medium tracking-[-0.025em]">
            {tUi("title")}
            <PlateChip plate={bill.plate} size="xl" province={bill.province} />
          </h1>
          <div className="ml-auto">
            <PrintButton label={tUi("open")} />
          </div>
        </div>
        <p className="text-sm text-muted-foreground">{tUi(bill.owedSatang === 0 ? "optional" : "preview")}</p>
      </div>

      <article className="print-doc flex flex-col rounded-[6px] bg-white px-5 py-8 text-[15px] text-black shadow-[0_1px_2px_rgba(17,17,19,0.06),0_24px_48px_-28px_rgba(17,17,19,0.35)] sm:min-h-[1123px] sm:p-[53px] print:min-h-[266mm] print:max-w-none print:rounded-none">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b-2 border-black pb-[18px]">
          <div>
            <p className="text-[22px] leading-[1.25] font-semibold tracking-[-0.01em]">{bill.workshopName}</p>
            <p className={cn("text-sm", SECOND)}>{bill.branchName}</p>
          </div>
          <div className="ml-auto text-right">
            <h2 className="text-[26px] leading-[1.2] font-semibold tracking-[-0.01em]">{t("title")}</h2>
            <p className="mt-1 text-base font-semibold">{t("reference", { number })}</p>
            {bill.revision > 0 && <p className="text-sm font-semibold">{t("revision", { count: bill.revision })}</p>}
            <p className={cn("text-sm", SECOND)}>{t("date", { date: formatDate(bill.closedAt, locale, "long") })}</p>
          </div>
        </header>

        <section className="grid gap-x-8 gap-y-4 pt-5 pb-6 sm:grid-cols-2">
          <div>
            <h3 className={cn("mb-1.5 text-[13px] font-normal", SECOND)}>{t("car")}</h3>
            <div className="flex items-center gap-3.5">
              {/* The plate as on the car, without its yellow: paper is black on white. */}
              <p className="flex flex-none flex-col items-center rounded-[6px] border-[1.5px] border-black px-3.5 pt-[3px] pb-0.5 text-xl leading-[1.2] font-semibold tracking-[0.02em] whitespace-nowrap">
                <span>{[plate.prefix, plate.number].filter(Boolean).join(" ")}</span>
                {bill.province && (
                  <span className="text-[10px] leading-[1.35] font-medium tracking-normal">{bill.province}</span>
                )}
              </p>
              <div className={cn("text-sm", SECOND)}>
                <p>{t("cooperative", { name: bill.cooperativeName })}</p>
                {bill.mileageKm != null && <p>{t("mileage", { km: bill.mileageKm.toLocaleString("en-US") })}</p>}
              </div>
            </div>
          </div>
          <div>
            <h3 className={cn("mb-1.5 text-[13px] font-normal", SECOND)}>{t("contractHolder")}</h3>
            <p className="text-xl leading-[1.3] font-semibold">{bill.chargedName}</p>
          </div>
        </section>

        <table className="w-full border-collapse">
          <thead className={SECOND}>
            <tr>
              <th className={cn(HEAD, "w-[30px] text-left")}>{t("number")}</th>
              <th className={cn(HEAD, "text-left")}>{t("item")}</th>
              <th className={cn(HEAD, "w-14 text-right sm:w-16")}>{t("quantity")}</th>
              <th className={cn(HEAD, "w-28 text-right max-sm:hidden")}>{t("unit")}</th>
              <th className={cn(HEAD, "w-24 text-right sm:w-28")}>{t("amount")}</th>
            </tr>
          </thead>
          {bill.items.map((item, index) => (
            // One body per piece of work, so it stays together across pages.
            <tbody key={item.id} className={cn("break-inside-avoid border-b [&>tr:last-child>td]:pb-3", RULE)}>
              <tr className="align-top font-medium">
                <td className={cn("pt-3 font-normal", SECOND)}>{index + 1}</td>
                <td className="pt-3">
                  {item.title}
                  {coop(item.payer) && <CoopMark label={t("cooperativePays")} />}
                </td>
                <td className="pt-3 text-right">1</td>
                <td className="pt-3 text-right max-sm:hidden">
                  {item.priceSatang == null ? "-" : formatBaht(item.priceSatang)}
                </td>
                <td className={cn("pt-3 text-right", coop(item.payer) && cn("font-normal", SECOND))}>
                  {item.priceSatang == null ? "-" : formatBaht(item.priceSatang)}
                </td>
              </tr>
              {item.parts.map((part) => (
                <tr key={part.lineId} className="align-top text-sm">
                  <td />
                  <td className="pt-1">
                    <span className={cn("mr-1.5 text-[12.5px]", SECOND)}>{t("part")}</span>
                    {part.name}
                    {coop(part.payer) && <CoopMark label={t("cooperativePays")} />}
                  </td>
                  <td className="pt-1 text-right">{part.quantity}</td>
                  <td className={cn("pt-1 text-right max-sm:hidden", part.unitSatang == null && SECOND)}>
                    {part.unitSatang == null ? t("notOnList") : formatBaht(part.unitSatang)}
                  </td>
                  <td className={cn("pt-1 text-right", coop(part.payer) && SECOND)}>
                    {part.totalSatang == null ? "-" : formatBaht(part.totalSatang)}
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>

        <section className="break-inside-avoid">
          {/* What the Cooperative pays stands apart, above the total it is not in. */}
          {bill.cooperativeSatang > 0 && (
            <p className={cn("flex items-baseline justify-end gap-6 py-3 text-sm", SECOND)}>
              <span>
                <span className="font-medium text-black">{t("cooperativePays")}</span> {t("notInTotal")}
              </span>
              <span className="w-24 text-right text-[15px] sm:w-28">{formatBaht(bill.cooperativeSatang)}</span>
            </p>
          )}
          <div className="flex items-center justify-between gap-6 border-y-2 border-black py-3.5">
            <p className="text-[17px] leading-[1.3] font-semibold">
              {t("owed")}
              <span className={cn("block text-sm font-normal", SECOND)}>{bill.chargedName}</span>
            </p>
            <p className="text-[32px] leading-[1.1] font-semibold tracking-[-0.02em] whitespace-nowrap">
              {formatBaht(bill.owedSatang)}
            </p>
          </div>
        </section>

        <footer className="mt-auto break-inside-avoid pt-14">
          <div className="grid grid-cols-2 gap-8 text-sm sm:gap-16">
            <p className="flex flex-wrap justify-between gap-x-3 border-t border-black pt-2">
              {t("signIssuer")}
              {bill.closedByName && <span className={SECOND}>{bill.closedByName}</span>}
            </p>
            <p className="border-t border-black pt-2">{t("signReceiver")}</p>
          </div>
          <p className={cn("mt-7 flex justify-between gap-4 border-t pt-2.5 text-[13px]", RULE, SECOND)}>
            <span>{t("statement")}</span>
            <span>{number}</span>
          </p>
        </footer>
      </article>
    </div>
  );
}

function CoopMark({ label }: { label: string }) {
  return (
    <span className="ml-2 inline-block rounded-[4px] border border-[#4b4b4f] px-1.5 align-[1px] text-xs leading-normal font-medium whitespace-nowrap">
      {label}
    </span>
  );
}
