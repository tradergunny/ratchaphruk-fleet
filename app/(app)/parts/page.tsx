import { findParts, PART_SEARCH_LIMIT } from "@/lib/parts";
import { can } from "@/lib/permissions";
import { tenantContext } from "@/lib/session";
import { stockLeft } from "@/lib/stock";
import { PartsList } from "./parts-list";

// The Parts List with its prices (issue 16), for the counter and the
// Manager; the Manager also adds parts and changes them. The Mechanic picks
// from the same list without prices, when requesting parts (issue 17).
// A part whose stock is counted shows what is left at each Branch the
// person can see (issue 61); only the Manager chooses which are counted.
//
// The price is read like any other field: lib/access.ts takes it out of the
// answer for a role that never sees one, and the table then has no price
// column.
export default async function PartsPage({ searchParams }: PageProps<"/parts">) {
  const { session, db } = await tenantContext("parts.view");
  const raw = (await searchParams).q;
  const q = typeof raw === "string" ? raw.trim() : "";
  const parts = await findParts(db, q);
  // One after another: the local dev database mixes up simultaneous queries.
  const stock = await stockLeft(db, { partIds: parts.filter((part) => part.counted).map((part) => part.id) });
  // The same order as each part's stock (lib/stock.ts).
  const branches = await db.branch.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });

  return (
    <PartsList
      parts={parts.map((part) => ({ ...part, stock: stock.get(part.id) ?? [] }))}
      branches={branches}
      q={q}
      limited={parts.length >= PART_SEARCH_LIMIT ? PART_SEARCH_LIMIT : null}
      canManage={can(session.role, "parts.manage")}
      canRecord={can(session.role, "stock.record")}
    />
  );
}
