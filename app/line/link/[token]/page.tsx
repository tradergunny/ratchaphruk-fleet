import { CalendarCheck, CircleAlert, Link2Off, MessageCircle, Wrench } from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { PlateChip } from "@/components/blocks/plate-chip";
import { lineLinkState } from "@/lib/line-link";
import { splitPlate } from "@/lib/normalize";
import taxi from "../../../(app)/taxi.svg";

// The page a person opens from a LINE link (issue 28). Public: they have no
// login. What protects it is the link's own secret, 144 random bits that only
// its hash in the database matches (lib/line-link.ts); it shows only the
// car's plate, never a name. Opening it changes nothing: the link is used
// when the person sends the message it prepares in the Workshop's LINE chat.
//
// Drawn for a phone inside LINE, 375px wide (DESIGN.md, The three ways in):
// the page is the white, the car leads, and the one action stays at the
// bottom edge.
export const dynamic = "force-dynamic";

export default async function LineLinkPage({ params }: PageProps<"/line/link/[token]">) {
  const { token } = await params;
  const t = await getTranslations("lineLink");
  const tCommon = await getTranslations("common");
  const { state, plate } = await lineLinkState(token);
  const basicId = process.env.LINE_OA_BASIC_ID?.trim();
  const ready = state === "ready" && plate;
  const { prefix, number } = splitPlate(plate ?? "");
  // The plate as the prepared LINE message spells it.
  const plateWords = [prefix, number].filter(Boolean).join(" ");

  return (
    <main className="mx-auto flex w-full max-w-[480px] flex-1 flex-col bg-card">
      <div className="flex flex-1 flex-col px-5 pt-3.5 pb-6">
        <p className="flex items-center gap-2.5 text-lg font-semibold">
          <span aria-hidden className="grid size-11 flex-none place-items-center rounded-full bg-muted text-primary">
            <Wrench className="size-5" strokeWidth={1.75} />
          </span>
          {tCommon("appName")}
        </p>

        {!ready ? (
          <div role="alert" className="flex flex-1 flex-col justify-center pt-6 pb-[72px]">
            <span aria-hidden className="grid size-14 place-items-center rounded-full bg-bad/8 text-bad">
              <Link2Off className="size-[26px]" strokeWidth={1.75} />
            </span>
            <h1 className="mt-[18px] text-2xl leading-tight font-semibold tracking-[-0.015em]">
              {t("page.refused")}
            </h1>
            <p className="mt-2 text-base text-muted-foreground text-pretty">
              {t(`reply.${state === "ready" ? "unknown" : state}`)}
            </p>
          </div>
        ) : (
          <>
            <div
              role="img"
              aria-label={t("page.plate", { plate: plateWords })}
              className="mt-4 flex flex-col items-center gap-2.5 rounded-card bg-muted px-4 pt-[18px] pb-5"
            >
              <Image src={taxi} alt="" priority className="h-auto w-full max-w-[250px]" />
              <PlateChip plate={plate} size="xl" />
            </div>
            <h1 className="mt-[22px] text-2xl leading-tight font-semibold tracking-[-0.015em] text-balance">
              {t("page.title")}
            </h1>

            {basicId ? (
              <>
                <h2 className="mt-6 text-sm text-muted-foreground">{t("page.after")}</h2>
                <ul className="divide-y text-base leading-[1.45]">
                  <li className="flex gap-3 py-3">
                    <CalendarCheck className="mt-0.5 size-5 flex-none text-muted-foreground" strokeWidth={1.75} aria-hidden />
                    {t("page.getInvites")}
                  </li>
                  <li className="flex gap-3 py-3">
                    <MessageCircle className="mt-0.5 size-5 flex-none text-muted-foreground" strokeWidth={1.75} aria-hidden />
                    {t("page.getAsk")}
                  </li>
                </ul>
                <h2 className="mt-3 text-sm text-muted-foreground">{t("page.how")}</h2>
                <ol className="mt-1 text-base leading-[1.45]">
                  {[t("page.step1"), t("page.step2")].map((step, index) => (
                    <li key={step} className="flex gap-3 py-2">
                      <span
                        aria-hidden
                        className="mt-px grid size-6 flex-none place-items-center rounded-full bg-muted text-[13px] font-semibold"
                      >
                        {index + 1}
                      </span>
                      {step}
                    </li>
                  ))}
                </ol>
                <p className="mt-2 text-sm text-muted-foreground">{t("page.once")}</p>
              </>
            ) : (
              <p role="status" className="mt-5 flex gap-2.5 rounded-[12px] bg-[#fdf2e8] px-3.5 py-3 font-medium text-warn">
                <CircleAlert className="mt-px size-5 flex-none" strokeWidth={1.75} aria-hidden />
                {t("page.notConfigured")}
              </p>
            )}
          </>
        )}
      </div>

      {ready && basicId && (
        <div className="sticky bottom-0 border-t bg-card px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <a
            href={`https://line.me/R/oaMessage/${encodeURIComponent(basicId)}/?${encodeURIComponent(
              t("page.message", { plate: plateWords, token }),
            )}`}
            className="flex h-14 items-center justify-center gap-2.5 rounded-[16px] bg-[#06c755] text-lg font-semibold text-white outline-none hover:brightness-105 focus-visible:ring-3 focus-visible:ring-ring/50 active:brightness-95"
          >
            <MessageCircle className="size-6" aria-hidden />
            {t("page.open")}
          </a>
        </div>
      )}
    </main>
  );
}
