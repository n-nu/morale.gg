import { NextRequest, NextResponse } from "next/server";

import {
  isStagingAccessEnabled,
} from "@/lib/deployment";

const STAGING_ACCESS_COOKIE = "morale_staging_access";

function isPublicStagingRoute(pathname: string): boolean {
  return (
    pathname === "/staging-access" ||
    pathname === "/staging-admin" ||
    pathname === "/admin/staging" ||
    pathname.startsWith("/api/staging-access/") ||
    pathname.startsWith("/api/auth/") ||
    pathname === "/api/health" ||
    pathname === "/healthz" ||
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico" ||
    pathname === "/favicon.svg" ||
    /\/[^/?]+\.(?:svg|png|jpg|jpeg|gif|ico|css|js|woff|woff2|map)$/i.test(pathname)
  );
}

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const stagingEnabled = isStagingAccessEnabled();
  const pathname = request.nextUrl.pathname;

  if (!stagingEnabled) {
    if (
      pathname === "/staging-access" ||
      pathname.startsWith("/staging-admin") ||
      pathname === "/admin/staging" ||
      pathname.startsWith("/api/staging-access/")
    ) {
      return new NextResponse("Not Found", { status: 404 });
    }
  } else if (pathname === "/dev/sign-in" || pathname.startsWith("/dev/sign-in/")) {
    return new NextResponse("Not Found", { status: 404 });
  }

  if (!stagingEnabled) return NextResponse.next();
  if (isPublicStagingRoute(pathname)) {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-staging-public-route", "true");
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  const token = request.cookies.get(STAGING_ACCESS_COOKIE)?.value;
  if (token) return NextResponse.next();

  const redirectUrl = request.nextUrl.clone();
  redirectUrl.pathname = "/staging-access";
  redirectUrl.search = "";
  redirectUrl.searchParams.set("next", pathname);
  const response = NextResponse.redirect(redirectUrl);
  response.cookies.delete(STAGING_ACCESS_COOKIE);
  return response;
}

export const config = {
  matcher: ["/((?!.*\\.(?:svg|png|jpg|jpeg|gif|ico|css|js|woff|woff2|map)$).*)"],
};
