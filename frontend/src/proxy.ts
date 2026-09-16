import { NextResponse, type NextRequest } from "next/server";
import {
  HOMEPAGE_DOCUMENT_LOCALE_HEADER,
  resolveProductRouteLocale,
} from "@/lib/research-dashboard/homepage-locale";

export function proxy(request: NextRequest) {
  const locale = resolveProductRouteLocale(
    request.nextUrl.pathname,
    request.nextUrl.searchParams.getAll("lang"),
  );
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(HOMEPAGE_DOCUMENT_LOCALE_HEADER, locale);
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)"],
};
