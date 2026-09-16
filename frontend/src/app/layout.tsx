import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import "./globals.css";
import { RouteAwareCustomCursor } from "@/components/custom-cursor";
import { HomepageSkipLink, Nav } from "@/components/nav";
import { HOMEPAGE_DOCUMENT_ENTRY_SCRIPT } from "@/lib/research-dashboard/homepage-document-entry";
import { SECONDARY_DOCUMENT_ENTRY_SCRIPT } from "@/lib/research-dashboard/secondary-document-entry";
import {
  HOMEPAGE_DOCUMENT_LOCALE_HEADER,
  getHomepageCopy,
  resolveProductDocumentLocaleHeader,
} from "@/lib/research-dashboard/homepage";

export const metadata: Metadata = {
  title: "Theme Alpha | AI Market Research System",
  description: "Theme Alpha AI Market Research System identifies opportunities, risks, and signals worth continued research amid market noise.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const requestHeaders = await headers();
  const locale = resolveProductDocumentLocaleHeader(
    requestHeaders.get(HOMEPAGE_DOCUMENT_LOCALE_HEADER),
  );
  const copy = getHomepageCopy(locale);
  return (
    <html
      lang={copy.htmlLang}
      className="h-full antialiased"
    >
      <head><script id="homepage-document-entry" dangerouslySetInnerHTML={{ __html: HOMEPAGE_DOCUMENT_ENTRY_SCRIPT }} /><script id="secondary-document-entry" dangerouslySetInnerHTML={{ __html: SECONDARY_DOCUMENT_ENTRY_SCRIPT }} /></head>
      <body className="min-h-full bg-background text-foreground">
        <Suspense fallback={null}>
          <RouteAwareCustomCursor />
        </Suspense>
        <Suspense fallback={<div className="h-28 bg-[#020208] sm:h-14" aria-hidden="true" />}>
          <HomepageSkipLink />
          <Nav />
        </Suspense>
        <main id="main-content">{children}</main>
      </body>
    </html>
  );
}
