import { VisitView } from "./visit-view";

// One Visit at its own address: a full page (visit-view.tsx).
export default async function VisitPage({ params, searchParams }: PageProps<"/visits/[id]">) {
  const { id } = await params;
  return <VisitView id={id} query={await searchParams} sheet={false} />;
}
