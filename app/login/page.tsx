import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Brand } from "@/components/blocks/brand";
import { LocaleToggle } from "@/components/blocks/locale-toggle";
import { LoginForm } from "./login-form";

// The mockup's sign-in: the form on the left, a quiet panel with the
// product's one promise on the right. The right panel leaves on narrow
// screens so the form is all a tablet or a phone shows.
export default async function LoginPage() {
  const t = await getTranslations();

  return (
    <main className="grid flex-1 gap-3.5 p-3.5 lg:grid-cols-2">
      <section className="flex flex-col p-4 sm:p-8">
        <div className="flex justify-end">
          <LocaleToggle />
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="flex w-full max-w-[420px] flex-col gap-5">
            <Brand size="lg" />
            <h1 className="text-[44px] leading-[1.15] font-medium tracking-[-0.03em]">
              {t("auth.welcome")}
            </h1>
            <LoginForm />
            <Link
              href="/tablet"
              className="self-start rounded-full py-1 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              {t("auth.useTablet")}
            </Link>
          </div>
        </div>
      </section>
      <section
        aria-hidden
        className="relative hidden overflow-hidden rounded-[26px] bg-linear-170 from-[#f1f1f2] from-0% via-[#dcdcde] via-58% to-[#a9a9ad] to-100% lg:block"
      >
        <p className="absolute right-9 bottom-8 left-9 text-[26px] leading-[1.3] font-medium tracking-[-0.02em] whitespace-pre-line">
          {t("common.tagline")}
        </p>
      </section>
    </main>
  );
}
