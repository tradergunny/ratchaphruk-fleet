import type { LucideIcon } from "lucide-react";

/** A card that says, plainly, that there is nothing here yet and why. */
export function EmptyState({
  icon: Icon,
  title,
  body,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
}) {
  return (
    <section className="flex flex-1 flex-col items-center justify-center rounded-card bg-card px-6 py-14 text-center shadow-card">
      <span
        aria-hidden
        className="grid size-14 place-items-center rounded-full bg-muted text-muted-foreground"
      >
        <Icon className="size-7" strokeWidth={1.5} />
      </span>
      <h2 className="mt-4 text-lg font-semibold">{title}</h2>
      <p className="mt-1 max-w-[36ch] text-muted-foreground text-pretty">{body}</p>
    </section>
  );
}
