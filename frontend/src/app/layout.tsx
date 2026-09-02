import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import { CustomCursor } from "@/components/custom-cursor";
import { Nav } from "@/components/nav";

export const metadata: Metadata = {
  title: "Theme Alpha | AI Opportunity Research System",
  description: "Theme Alpha 是一个用于探索市场机会与研究证据的实验性 AI 研究系统。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="zh-CN"
      className="h-full antialiased"
    >
      <body className="min-h-full bg-background text-foreground">
        <a
          href="#main-content"
          className="fixed left-4 top-3 z-[100] inline-flex min-h-11 min-w-11 -translate-y-20 items-center bg-sky-300 px-4 py-2 text-sm font-semibold text-slate-950 transition-transform motion-reduce:transition-none focus:translate-y-0 focus:outline-2 focus:outline-offset-2 focus:outline-white"
        >
          跳到主要内容
        </a>
        <CustomCursor />
        <Suspense fallback={<div className="h-14 bg-[#020208]" aria-hidden="true" />}>
          <Nav />
        </Suspense>
        <main id="main-content">{children}</main>
      </body>
    </html>
  );
}
