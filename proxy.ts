import { NextResponse } from "next/server";
import { auth } from "@/auth";

// Route protection: everything except /login (and the auth API) requires a
// session. Next 16: this file replaces middleware.ts and runs on Node.js.
// There is no public route yet. Whoever adds one (the driver's LINE pages in
// release 3) must name it in the matcher and say here what protects it.
export const proxy = auth((req) => {
  const isLoggedIn = !!req.auth;
  const isLoginPage = req.nextUrl.pathname === "/login";

  if (!isLoggedIn && !isLoginPage) {
    return NextResponse.redirect(new URL("/login", req.nextUrl));
  }
  if (isLoggedIn && isLoginPage) {
    return NextResponse.redirect(new URL("/", req.nextUrl));
  }
});

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon\\.ico|icon\\.svg).*)"],
};
