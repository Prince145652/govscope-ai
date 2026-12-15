import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

// Variable Inter (no fixed weights), so the theme's in-between Medium (560)
// renders as set.
const inter = Inter({
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "GovScope AI · Ask your DAO. Get the interface you need.",
  description:
    "AI-powered DAO governance intelligence platform built with OpenUI and Next.js for treasury analytics, proposal risk auditing, and delegate insights.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-openui-theme="dark" suppressHydrationWarning>
      <body className={inter.className}>{children}</body>
    </html>
  );
}
