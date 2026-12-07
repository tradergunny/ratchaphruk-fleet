import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PrintButton } from "@/components/blocks/print-button";
import { formatDate } from "@/lib/dates";
import { formatBaht } from "@/lib/money";
import { splitPlate } from "@/lib/normalize";
import { repairBill } from "@/lib/repair-bill";
import { actorOf, tenantContext } from "@/lib/session";
import { cn } from "@/lib/utils";
import { formatVisitNumber } from "@/lib/visit-number";

// The printed Repair Bill (issue 24): the statement that closes a Visit, in
// Thai, for the driver. It states a cost, never a payment, and totals only
// what the Contract Holder owes. Printed with the browser's own dialog on A4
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
  const coop = (payer: string) => payer === "COOPERATIVE";

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div className="no-print flex flex-wrap items-center gap-3">
        <Link
          href={`/visits/${id}`}
          className="flex h-11 items-center gap-2 rounded-full bg-card px-4 font-medium shadow-card hover:bg-muted"
        >
          <ArrowLeft className="size-5" aria-hidden />
          {tUi("back")}
        </Link>
        <div className="ml-auto">
          <PrintButton />
        </div>
      </div>

      <article className="print-doc flex flex-col gap-6 rounded-card bg-card px-6 py-8 text-[15px] text-black shadow-card sm:px-10">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-black/20 pb-4">
          <div>
            <p className="text-lg font-semibold">{bill.workshopName}</p>
            <p className="text-black/70">{bill.branchName}</p>
          </div>
          <div className="text-right">
            <h1 className="text-2xl font-semibold">{t("title")}</h1>
            <p>{t("reference", { number: formatVisitNumber(bill.number) })}</p>
            {bill.revision > 0 && (
              <p className="font-semibold">{t("revision", { count: bill.revision })}</p>
            )}
            <p>{t("date", { date: formatDate(bill.closedAt, locale, "long") })}</p>
          </div>
        </header>

        <section className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-sm text-black/60">{t("car")}</p>
            <p className="text-lg font-semibold">
              {t("plate", { plate: [plate.prefix, plate.number].filter(Boolean).join(" ") })}
            </p>
            <p>{[bill.province, t("cooperative", { name: bill.cooperativeName })].filter(Boolean).join(" · ")}</p>
            {bill.mileageKm != null && <p>{t("mileage", { km: bill.mileageKm.toLocaleString("en-US") })}</p>}
          </div>
          <div>
            <p className="text-sm text-black/60">{t("contractHolder")}</p>
            <p className="text-lg font-semibold">{bill.chargedName}</p>
          </div>
        </section>

        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-black/40 text-left text-sm">
              <th className="py-2 font-semibold">{t("item")}</th>
              <th className="w-16 py-2 text-right font-semibold">{t("quantity")}</th>
              <th className="w-28 py-2 text-right font-semibold">{t("unit")}</th>
              <th className="w-32 py-2 text-right font-semibold">{t("amount")}</th>
            </tr>
          </thead>
          {bill.items.map((item, index) => (
            // One body per piece of work, so it stays together across pages.
            <tbody key={item.id} className="break-inside-avoid border-b border-black/15">
              <tr className="align-top">
                <td className="pt-3 pb-1 font-semibold">
                  {index + 1}. {item.title}
                  {coop(item.payer) && <CoopMark label={t("cooperativePays")} />}
                </td>
                <td className="pt-3 pb-1 text-right">1</td>
                <td className="pt-3 pb-1 text-right">{item.priceSatang == null ? "-" : formatBaht(item.priceSatang)}</td>
                <td className={cn("pt-3 pb-1 text-right", coop(item.payer) && "text-black/50")}>
                  {item.priceSatang == null ? "-" : formatBaht(item.priceSatang)}
                </td>
              </tr>
              {item.parts.map((part) => (
                <tr key={part.lineId} className="align-top text-[14px]">
                  <td className="py-0.5 pl-5">
                    {t("part")}: {part.name}
                    {coop(part.payer) && <CoopMark label={t("cooperativePays")} />}
                  </td>
                  <td className="py-0.5 text-right">{part.quantity}</td>
                  <td className="py-0.5 text-right">
                    {part.unitSatang == null ? t("notOnList") : formatBaht(part.unitSatang)}
                  </td>
                  <td className={cn("py-0.5 text-right", coop(part.payer) && "text-black/50")}>
                    {part.totalSatang == null ? "-" : formatBaht(part.totalSatang)}
                  </td>
                </tr>
              ))}
              <tr>
                <td className="pb-3" colSpan={4} />
              </tr>
            </tbody>
          ))}
        </table>

        <section className="flex break-inside-avoid flex-col items-end gap-1">
          <p className="flex items-baseline gap-6 border-t-2 border-black pt-3">
            <span className="text-lg font-semibold">{t("owed")}</span>
            <span className="text-2xl font-semibold">{formatBaht(bill.owedSatang)}</span>
          </p>
          {bill.cooperativeSatang > 0 && (
            <p className="text-black/70">{t("cooperativeShare", { amount: formatBaht(bill.cooperativeSatang) })}</p>
          )}
        </section>

        <footer className="flex flex-wrap justify-between gap-2 border-t border-black/20 pt-3 text-sm text-black/70">
          <span>{t("statement")}</span>
          {bill.closedByName && <span>{t("issuedBy", { name: bill.closedByName })}</span>}
        </footer>
      </article>
    </div>
  );
}

function CoopMark({ label }: { label: string }) {
  return (
    <span className="ml-2 inline-block rounded border border-black/50 px-1.5 text-[12px] font-medium whitespace-nowrap">
      {label}
    </span>
  );
}
