import { VisitView } from "../../../visits/[id]/visit-view";

// A Visit opened from another page of the app slides in as a side sheet over
// that page (DESIGN.md, the Visit Side Sheet): the person does not leave where
// they were. Its own address still opens it as a full page.
export default async function VisitSheetPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  return <VisitView id={id} query={await searchParams} sheet />;
}
