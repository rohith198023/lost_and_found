import { Suspense } from "react";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { MotionShell } from "@/components/layout/MotionShell";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "The Lost & Found Detective | AI-Powered Recovery Platform",
  description:
    "Reunite lost belongings with their rightful owners using multimodal Gemini AI matching, geographic intelligence, and secure ownership verification.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-indigo-600 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
        >
          Skip to main content
        </a>
        <Suspense fallback={<div className="h-16 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)]" />}>
          <Navbar />
        </Suspense>
        <main id="main-content" className="flex-1">
          <Suspense fallback={<div className="mx-auto max-w-7xl px-4 py-10 text-sm text-[var(--text-muted)]">Loading...</div>}>
            <MotionShell>{children}</MotionShell>
          </Suspense>
        </main>
        <Footer />
      </body>
    </html>
  );
}
