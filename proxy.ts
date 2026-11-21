import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { TABLET_COOKIE } from "@/lib/tablet";

// Route protection: every page needs a session except the two ways in.
// Next 16: this file replaces middleware.ts and runs on Node.js.
//
// - /login: email and password.
// - /tablet: name and PIN. It is not open to the world: the page itself shows
//   nothing unless this browser holds a Tablet's secret (lib/tablet.ts).
//
// Whoever adds another public route (the driver's LINE pages in release 3)
// must name it here and say what protects it.
const PUBLIC_PATHS = new Set(["/login", "/tablet"]);

export const proxy = auth((req) => {
  const isLoggedIn = !!req.auth;
  const isPublic = PUBLIC_PATHS.has(req.nextUrl.pathname);

  if (!isLoggedIn && !isPublic) {
    // A set-up Tablet goes back to its list of names, not to the email form.
    const onTablet = req.cookies.has(TABLET_COOKIE);
    return NextResponse.redirect(new URL(onTablet ? "/tablet" : "/login", req.nextUrl));
  }
  if (isLoggedIn && isPublic) {
    return NextResponse.redirect(new URL("/", req.nextUrl));
  }
});

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon\\.ico|icon\\.svg).*)"],
};
