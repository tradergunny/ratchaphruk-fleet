import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { WORKSHOP_TIME_ZONE } from "@/lib/dates";
import { defaultLocale, isLocale, LOCALE_COOKIE } from "./config";

// Cookie-based locale, no URL prefix: the app lives behind a login, so the
// per-User locale travels as a cookie that login syncs with User.locale.
// Thai is the default; English is there for whoever supports the workshop.
// A document fixed to one language, such as the Thai Repair Bill, asks for
// it explicitly (getTranslations({ locale })), and that wins over the cookie.
export default getRequestConfig(async ({ locale: asked }) => {
  const store = await cookies();
  const cookieValue = store.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(asked) ? asked : isLocale(cookieValue) ? cookieValue : defaultLocale;

  return {
    locale,
    timeZone: WORKSHOP_TIME_ZONE,
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});
