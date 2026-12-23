import { NextResponse, type NextRequest } from "next/server";

// Runs before the app pages (see `matcher`). Visitors with no login cookie are
// sent to /login, except in sample mode (?sample=1), which anyone may try.
//
// This only checks that a cookie exists: the backend checks that it's valid on
// every /api call, and the app layout sends people back here when it isn't.
// The router's own data requests for a page like /reconciliations/[id] leave
// out the query string, so ?sample=1 is lost (and Next.js hides its `rsc`
// header from the proxy). The page that made the request (Referer) still shows
// sample mode. Letting those through is safe: app pages hold no data of their
// own, and CurrentUserProvider sends a logged-out visitor outside sample mode
// to /login on the first 401.
const isSampleUrl = (url: string | null) => {
  if (!url) return false;
  try {
    return new URL(url).searchParams.get("sample") === "1";
  } catch {
    return false;
  }
};

export const proxy = (request: NextRequest) => {
  const hasLogin = request.cookies.has("session");
  const isSample =
    request.nextUrl.searchParams.get("sample") === "1" ||
    isSampleUrl(request.headers.get("referer"));
  if (hasLogin || isSample) return NextResponse.next();

  const login = new URL("/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(login);
};

export const config = {
  matcher: ["/dashboard", "/clients/:path*", "/reconciliations/:path*", "/review", "/reports"],
};
