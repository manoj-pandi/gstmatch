import { NextResponse, type NextRequest } from "next/server";

// Runs before the app pages (see `matcher`). Visitors with no login cookie are
// sent to /login, except in sample mode (?sample=1), which anyone may try.
//
// This only checks that a cookie exists: the backend checks that it's valid on
// every /api call, and the app layout sends people back here when it isn't.
export const proxy = (request: NextRequest) => {
  const hasLogin = request.cookies.has("session");
  const isSample = request.nextUrl.searchParams.get("sample") === "1";
  if (hasLogin || isSample) return NextResponse.next();

  const login = new URL("/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(login);
};

export const config = {
  matcher: ["/dashboard", "/clients/:path*", "/reconciliations/:path*", "/review", "/reports"],
};
