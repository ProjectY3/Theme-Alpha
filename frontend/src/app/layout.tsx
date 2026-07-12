import type { Metadata } from "next";
import "./globals.css";
import { CustomCursor } from "@/components/custom-cursor";

export const metadata: Metadata = {
  title: "Theme Alpha",
  description: "主题轮动选股系统",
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
        <CustomCursor />
        {children}
      </body>
    </html>
  );
}
