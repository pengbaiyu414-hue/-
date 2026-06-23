import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Flow",
  description: "A generative digital organism driven by voice, time, and weather.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const htmlClassName = [geistSans.variable, geistMono.variable, "h-full", "antialiased"].join(" ");

  return (
    <html lang="zh-CN" className={htmlClassName}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
