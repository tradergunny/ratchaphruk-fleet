import { Package } from "lucide-react";

/** In place of a plate, for parts the workshop asked for its own use. */
export function WorkshopMark({ label }: { label: string }) {
  return (
    <span className="flex w-fit items-center gap-1.5 rounded-[5px] bg-muted px-2 py-0.5 text-sm font-medium whitespace-nowrap text-muted-foreground">
      <Package className="size-4 flex-none" strokeWidth={1.75} aria-hidden />
      {label}
    </span>
  );
}
