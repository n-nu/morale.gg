import { NextRequest, NextResponse, type NextFetchEvent, type NextMiddleware } from "next/server";
import type { NextAuthRequest } from "next-auth";

import { auth } from "@/auth";
import {
  isStagingAccessEnabled,
} from "@/lib/deployment";
import { hasValidStagingAccessSession, isStagingAccessRequired, STAGING_ACCESS_COOKIE } from "@/lib/staging-access";
import { isWebsiteAdmin } from "@/lib/website-admin";

function isPublicStagingRoute(pathname: string): boolean {
  return (
    pathname === "/staging-access" ||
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

const developerAuthorization: (request: NextAuthRequest, event: NextFetchEvent) => NextResponse = (request) => {
  if (isWebsiteAdmin(request.auth?.user)) {
    return forwardStagingRequest(request);
  }

  const redirectUrl = request.nextUrl.clone();
  redirectUrl.pathname = "/staging-access";
  redirectUrl.search = "";
  redirectUrl.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  const response = NextResponse.redirect(redirectUrl);
  response.cookies.delete(STAGING_ACCESS_COOKIE);
  return response;
};

const authorizeDeveloper: NextMiddleware = auth(developerAuthorization);

function forwardStagingRequest(request: NextRequest, publicRoute = false): NextResponse {
  const requestHeaders = new Headers(request.headers);
  // Always overwrite the client value; only this middleware may mark a public route.
  requestHeaders.set("x-staging-public-route", String(publicRoute));
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export async function middleware(request: NextRequest, event: NextFetchEvent) {
  const stagingEnabled = isStagingAccessEnabled();
  const pathname = request.nextUrl.pathname;

  if (!stagingEnabled) {
    if (
      pathname === "/staging-access" ||
      pathname.startsWith("/staging-admin") ||
      pathname === "/dev/staging" ||
      pathname.startsWith("/api/staging-access/")
    ) {
      return new NextResponse("Not Found", { status: 404 });
    }
  } else if (pathname === "/dev/sign-in" || pathname.startsWith("/dev/sign-in/")) {
    return new NextResponse("Not Found", { status: 404 });
  }

  if (!stagingEnabled) return NextResponse.next();
  if (isPublicStagingRoute(pathname)) {
    return forwardStagingRequest(request, true);
  }
  if (!(await isStagingAccessRequired())) return forwardStagingRequest(request);

  const token = request.cookies.get(STAGING_ACCESS_COOKIE)?.value;
  if (await hasValidStagingAccessSession(token)) return forwardStagingRequest(request);

  return authorizeDeveloper(request, event);
}

export const config = {
  runtime: "nodejs",
  matcher: ["/((?!.*\\.(?:svg|png|jpg|jpeg|gif|ico|css|js|woff|woff2|map)$).*)"],
};
