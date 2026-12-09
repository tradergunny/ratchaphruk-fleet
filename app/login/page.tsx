import { ChevronRight, Tablet } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Brand } from "@/components/blocks/brand";
import { LocaleToggle } from "@/components/blocks/locale-toggle";
import taxi from "../(app)/taxi.svg";
import { LoginForm } from "./login-form";

// The mockup's sign-in (DESIGN.md, The three ways in): the form on the left,
// the taxi and the product's one promise on a grey panel at the right. The
// panel leaves below 1024px, so the form is all a tablet or a phone shows.
export default async function LoginPage() {
  const t = await getTranslations();

  return (
    <main className="grid flex-1 gap-3.5 p-3.5 lg:grid-cols-2">
      <section className="flex flex-col px-1.5 pt-0 pb-2.5 sm:px-[18px] sm:pt-3.5 sm:pb-[18px]">
        <div className="flex items-center justify-between gap-3">
          <Brand />
          <LocaleToggle />
        </div>
        <div className="flex flex-1 justify-center pt-11 pb-6 lg:items-center lg:py-10">
          <div className="flex w-full max-w-[400px] flex-col">
            <h1 className="text-[28px] leading-[1.2] font-semibold tracking-[-0.022em] sm:text-[32px]">
              {t("auth.title")}
            </h1>
            <p className="mt-1.5 mb-7 text-muted-foreground">{t("auth.forWhom")}</p>
            <LoginForm />
            <p className="mt-3.5 text-[13.5px] text-muted-foreground text-pretty">{t("auth.forgot")}</p>
            <Link
              href="/tablet"
              className="group mt-6 flex min-h-16 items-center gap-3 border-t pt-[18px] outline-none"
            >
              <span
                aria-hidden
                className="grid size-10 flex-none place-items-center rounded-full bg-card text-muted-foreground shadow-card group-hover:text-foreground group-focus-visible:ring-3 group-focus-visible:ring-ring/50"
              >
                <Tablet className="size-[18px]" strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium underline-offset-4 group-hover:underline">
                  {t("auth.tabletTitle")}
                </span>
                <span className="block text-[13.5px] text-muted-foreground">{t("auth.tabletHint")}</span>
              </span>
              <ChevronRight
                aria-hidden
                className="size-[18px] flex-none text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                strokeWidth={1.75}
              />
            </Link>
          </div>
        </div>
      </section>
      <section aria-hidden className="bg-shell relative hidden overflow-hidden rounded-[26px] lg:block">
        {/* Larger than the panel on purpose: the tail runs off its right edge. */}
        <Image
          src={taxi}
          alt=""
          priority
          className="absolute top-1/2 left-[7%] h-auto w-[122%] max-w-none -translate-y-[58%]"
        />
        <p className="absolute right-10 bottom-9 left-10 text-[28px] leading-[1.3] font-semibold tracking-[-0.02em] whitespace-pre-line">
          {t("common.tagline")}
        </p>
      </section>
    </main>
  );
}
