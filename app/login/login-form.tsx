"use client";

import { ArrowRight, CircleAlert, Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { login, type LoginState } from "./actions";

// White on the page's pale ground, as the mockup's sign-in draws its fields.
const FIELD =
  "h-[52px] rounded-[14px] border-border bg-card px-3.5 text-base focus-visible:border-primary focus-visible:ring-primary-soft md:text-base";
const LABEL = "mb-1.5 block text-sm text-muted-foreground";

export function LoginForm() {
  const t = useTranslations("auth");
  const [state, formAction, pending] = useActionState<LoginState, FormData>(login, {});
  const [showPassword, setShowPassword] = useState(false);
  const refused = Boolean(state.error) && !pending;

  return (
    <form action={formAction} className="flex flex-col">
      <label htmlFor="email" className={LABEL}>
        {t("email")}
      </label>
      <Input
        id="email"
        name="email"
        type="email"
        autoComplete="username"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        required
        autoFocus
        className={FIELD}
      />
      <label htmlFor="password" className={`${LABEL} mt-5`}>
        {t("password")}
      </label>
      <div className="relative">
        <Input
          id="password"
          name="password"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          required
          aria-invalid={refused || undefined}
          aria-describedby={refused ? "login-refused" : undefined}
          className={`${FIELD} pr-12 aria-invalid:border-bad aria-invalid:ring-0`}
        />
        <button
          type="button"
          onClick={() => setShowPassword((shown) => !shown)}
          aria-label={showPassword ? t("hidePassword") : t("showPassword")}
          aria-pressed={showPassword}
          className="absolute top-1.5 right-1.5 grid size-10 place-items-center rounded-[10px] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {showPassword ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
        </button>
      </div>
      {refused && (
        <p id="login-refused" role="alert" className="mt-3 flex items-center gap-2 text-sm font-medium text-bad">
          <CircleAlert className="size-[18px] flex-none" strokeWidth={1.75} aria-hidden />
          {t("invalidCredentials")}
        </p>
      )}
      <Button
        type="submit"
        disabled={pending}
        className="fill-primary mt-6 h-[52px] gap-2 rounded-[14px] text-base font-medium hover:brightness-105"
      >
        {pending ? t("submitting") : t("submit")}
        {!pending && <ArrowRight className="size-[18px]" strokeWidth={1.75} aria-hidden />}
      </Button>
    </form>
  );
}
