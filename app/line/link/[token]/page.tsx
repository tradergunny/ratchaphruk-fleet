import { CircleAlert, MessageCircle } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Brand } from "@/components/blocks/brand";
import { PlateChip } from "@/components/blocks/plate-chip";
import { lineLinkState } from "@/lib/line-link";
import { splitPlate } from "@/lib/normalize";

// The page a person opens from a LINE link (issue 28). Public: they have no
// login. What protects it is the link's own secret, 144 random bits that only
// its hash in the database matches (lib/line-link.ts); it shows only the
// car's plate, never a name. Opening it changes nothing: the link is used
// when the person sends the message it prepares in the Workshop's LINE chat.
export const dynamic = "force-dynamic";

export default async function LineLinkPage({ params }: PageProps<"/line/link/[token]">) {
  const { token } = await params;
  const t = await getTranslations("lineLink");
  const { state, plate } = await lineLinkState(token);
  const basicId = process.env.LINE_OA_BASIC_ID?.trim();

  let body;
  if (state !== "ready" || !plate) {
    body = (
      <div role="alert" className="flex flex-col gap-3 rounded-card bg-bad/10 px-5 py-5 text-bad">
        <p className="flex items-center gap-2 text-lg font-semibold">
          <CircleAlert className="size-5" aria-hidden />
          {t("page.refused")}
        </p>
        <p className="text-foreground">{t(`reply.${state === "ready" ? "unknown" : state}`)}</p>
      </div>
    );
  } else {
    const { prefix, number } = splitPlate(plate);
    const message = t("page.message", { plate: [prefix, number].filter(Boolean).join(" "), token });
    body = (
      <div className="flex flex-col gap-4">
        <PlateChip plate={plate} size="xl" />
        <p className="text-lg">{t("page.ready", { plate: [prefix, number].filter(Boolean).join(" ") })}</p>
        {basicId ? (
          <>
            <p className="text-muted-foreground">{t("page.readyStep")}</p>
            <a
              href={`https://line.me/R/oaMessage/${encodeURIComponent(basicId)}/?${encodeURIComponent(message)}`}
              className="flex h-14 items-center justify-center gap-2 rounded-[16px] bg-[#06c755] text-lg font-semibold text-white hover:brightness-105"
            >
              <MessageCircle className="size-6" aria-hidden />
              {t("page.open")}
            </a>
          </>
        ) : (
          <p role="status" className="rounded-[14px] bg-warn/10 px-4 py-3 font-medium text-warn">
            {t("page.notConfigured")}
          </p>
        )}
      </div>
    );
  }

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="flex w-full max-w-[420px] flex-col gap-5 rounded-card bg-card px-6 py-7 shadow-card">
        <Brand />
        <h1 className="text-[28px] leading-[1.2] font-medium tracking-[-0.02em]">{t("page.title")}</h1>
        {body}
      </div>
    </main>
  );
}
