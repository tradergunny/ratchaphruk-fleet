import { getTranslations } from "next-intl/server";
import { AutoRefresh } from "@/components/blocks/auto-refresh";
import { counterRequisitions } from "@/lib/requisitions";
import { tenantContext } from "@/lib/session";
import { RequisitionCard } from "./requisition-card";

// The counter's Parts Requisitions (issue 23): every one still in the parts
// room, oldest first, then the latest signed. A Clerk sees their Branch; a
// Manager every Branch, each card naming its Branch. No price.
export default async function RequisitionsPage() {
  const { session, db } = await tenantContext("requisition.list");
  const t = await getTranslations("reqList");
  const { open, signed } = await counterRequisitions(db);
  const manager = session.branchId == null;
  const branches = manager ? await db.branch.findMany({ select: { id: true, name: true } }) : [];
  const branchName = (id: string) => (manager ? branches.find((branch) => branch.id === id)?.name : undefined);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <AutoRefresh />
      <section className="flex flex-col gap-3 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">{t("openTitle", { count: open.length })}</h1>
          <p className="text-muted-foreground">{t("openHint")}</p>
        </div>
        {open.length === 0 ? (
          <p className="rounded-[16px] bg-muted px-4 py-4 text-muted-foreground">{t("noOpen")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {open.map((requisition) => (
              <li key={requisition.id}>
                <RequisitionCard requisition={requisition} showWho showDate branchName={branchName(requisition.branchId)} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold">{t("signedTitle")}</h2>
          <p className="text-muted-foreground">{t("signedHint")}</p>
        </div>
        {signed.length === 0 ? (
          <p className="rounded-[16px] bg-muted px-4 py-4 text-muted-foreground">{t("noSigned")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {signed.map((requisition) => (
              <li key={requisition.id}>
                <RequisitionCard requisition={requisition} showWho showDate branchName={branchName(requisition.branchId)} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
