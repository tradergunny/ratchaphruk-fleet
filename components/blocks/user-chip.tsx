"use client";

import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { logout } from "@/app/login/actions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { StaffRole } from "@/lib/generated/prisma/enums";

/** Who is signed in, with their role, and the way out. */
export function UserChip({ name, role }: { name: string; role: StaffRole }) {
  const t = useTranslations();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex items-center gap-2.5 rounded-full bg-card p-1.5 text-left shadow-card outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 sm:pr-4"
        aria-label={t("shell.account")}
      >
        <span
          aria-hidden
          className="grid size-9 flex-none place-items-center rounded-full bg-primary-soft text-sm font-semibold text-primary"
        >
          {name.trim().slice(0, 1)}
        </span>
        {/* On a phone the initial alone stands for the person; the menu still names the way out. */}
        <span className="hidden min-w-0 sm:block">
          <span className="block max-w-40 truncate text-sm leading-tight font-semibold">{name}</span>
          <span className="block truncate text-xs leading-tight text-muted-foreground">
            {t(`roles.${role}`)}
          </span>
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => {
            void logout();
          }}
        >
          <LogOut className="size-4" />
          {t("auth.signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
