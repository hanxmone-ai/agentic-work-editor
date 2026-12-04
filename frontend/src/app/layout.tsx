import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Agentic 作品编辑器 · 我的合租室友是主播",
  description: "作品建模 · Agent Harness 编辑链路 · 390px 手机端运行时与上下文检查器",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
