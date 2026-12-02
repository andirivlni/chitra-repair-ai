import { NextRequest, NextResponse } from "next/server";
import { VALID_APP_ROUTES } from "@/lib/rbac-shared";

const PUBLIC_PATHS = ["/login"];

function isStaticOrApiPath(pathname: string): boolean {
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/video/")
  ) {
    return true;
  }
  return /\.(?:png|jpg|jpeg|gif|svg|ico|webp|json|mp4|webm|css|js|map|txt)$/i.test(
    pathname
  );
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isStaticOrApiPath(pathname) || PUBLIC_PATHS.includes(pathname)) {
    return NextResponse.next();
  }

  const hasSessionCookie = Boolean(
    request.cookies.get("better-auth.session_token")?.value ||
      request.cookies.get("__Secure-better-auth.session_token")?.value
  );

  if (!hasSessionCookie) {
    const loginUrl = new URL("/login", request.url);
    if (pathname !== "/" && VALID_APP_ROUTES.has(pathname)) {
      loginUrl.searchParams.set("next", pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
