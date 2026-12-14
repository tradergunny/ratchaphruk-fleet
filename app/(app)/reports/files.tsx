import {
  Download,
  FileSpreadsheet,
  FlaskConical,
  Layers,
  Lock,
  Package,
  ReceiptText,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { SectionTitle } from "@/components/blocks/section-title";
import { can } from "@/lib/permissions";
import type { StaffRole } from "@/lib/generated/prisma/enums";

/**
 * Every Excel file the app makes, in one place (DRAFT for the founder,
 * 2026-12-14, option A: not yet approved). One Soft Grey tile per file, for
 * the days and the Branch chosen at the top of the reports page, so nothing
 * here has dates of its own. A file a role may not download is not shown.
 */
type FileKey = "parts" | "revenue" | "office";

type FileTile = {
  key: FileKey;
  icon: LucideIcon;
  href: string;
  sheets: string[];
  managerOnly: boolean;
  provisional: boolean;
};

export async function ReportFiles({
  role,
  from,
  to,
  branchId,
  period,
  branchName,
}: {
  role: StaffRole;
  from: string;
  to: string;
  /** The Branch chosen, or none for every Branch. */
  branchId: string | undefined;
  period: string;
  branchName: string;
}) {
  const [t, tParts, tRevenue] = await Promise.all([
    getTranslations("reports.files"),
    getTranslations("partsFile"),
    getTranslations("reportsFile"),
  ]);
  const query = (extra: Record<string, string> = {}) =>
    new URLSearchParams({
      from,
      to,
      ...(branchId ? { branch: branchId } : {}),
      ...extra,
    }).toString();

  const tiles: FileTile[] = [];
  if (can(role, "parts.export")) {
    tiles.push({
      key: "parts",
      icon: Package,
      // The parts file names every Branch "all".
      href: `/overview/parts?${new URLSearchParams({ from, to, branch: branchId ?? "all" })}`,
      sheets: [tParts("summarySheet"), tParts("detailSheet")],
      managerOnly: true,
      provisional: false,
    });
  }
  tiles.push({
    key: "revenue",
    icon: Wallet,
    href: `/reports/export?${query()}`,
    sheets: [
      tRevenue("sheets.days"),
      tRevenue("sheets.months"),
      tRevenue("sheets.cars"),
    ],
    managerOnly: false,
    provisional: true,
  });
  if (can(role, "office.export")) {
    tiles.push({
      key: "office",
      icon: ReceiptText,
      href: `/reports/office-file?${query()}`,
      sheets: [t("office.sheet")],
      managerOnly: true,
      provisional: true,
    });
  }

  return (
    <section
      id="files"
      aria-labelledby="files-title"
      className="scroll-mt-6 rounded-card bg-card px-5 py-6 shadow-card sm:px-7"
    >
      <SectionTitle
        icon={FileSpreadsheet}
        title={<span id="files-title">{t("title")}</span>}
        count={tiles.length}
        hint={t("hint", { period, branch: branchName })}
      />
      <ul
        className={
          tiles.length === 1
            ? "mt-5 grid gap-3 lg:max-w-[440px]"
            : "mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3"
        }
      >
        {tiles.map((tile) => (
          <li
            key={tile.key}
            className="flex min-w-0 flex-col rounded-[18px] bg-muted p-4 sm:p-5"
          >
            <div className="flex items-start gap-3">
              <span
                aria-hidden
                className="grid size-11 flex-none place-items-center rounded-[13px] bg-card text-foreground"
              >
                <tile.icon className="size-[20px]" strokeWidth={1.75} />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[17px] leading-snug font-semibold tracking-[-0.01em]">
                  {t(`${tile.key}.title`)}
                </h3>
                <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
                  {t(`${tile.key}.hint`)}
                </p>
              </div>
            </div>

            <dl className="mt-4 mb-5 flex flex-col gap-2 text-[13.5px] text-muted-foreground">
              <Meta icon={Layers} label={t("sheetsLabel")}>
                <span className="flex flex-wrap gap-1.5">
                  {tile.sheets.map((sheet) => (
                    <span
                      key={sheet}
                      className="rounded-full bg-card px-2.5 py-0.5 text-[13px] text-foreground"
                    >
                      {sheet}
                    </span>
                  ))}
                </span>
              </Meta>
              <Meta
                icon={tile.managerOnly ? Lock : Users}
                label={t("whoLabel")}
              >
                {t(tile.managerOnly ? "managerOnly" : "managerAndClerk")}
              </Meta>
              {tile.provisional && (
                <Meta icon={FlaskConical} label={t("layoutLabel")}>
                  {t("provisional")}
                </Meta>
              )}
            </dl>

            {/* The button keeps to the tile's foot, so three tiles line up whatever their text. */}
            <div className="mt-auto flex items-center gap-3 border-t border-foreground/[0.07] pt-4">
              <span className="min-w-0 flex-1 text-[13px] text-faint">
                {t("format", { count: tile.sheets.length })}
              </span>
              {/* A file, not a page: a plain link, so it is never prefetched. White on Soft Grey: never the filled blue. */}
              <a
                href={tile.href}
                className="flex h-11 flex-none items-center gap-2 rounded-[12px] bg-card px-4 text-[15px] font-medium outline-none hover:bg-card/70 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <Download
                  className="size-[17px]"
                  strokeWidth={1.75}
                  aria-hidden
                />
                {t("download")}
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One fact about a file: an icon, its label for a screen reader, and what it says. */
function Meta({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-2">
      <Icon
        className="mt-[3px] size-[15px] flex-none text-faint"
        strokeWidth={1.75}
        aria-hidden
      />
      <dt className="sr-only">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}
