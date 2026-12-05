import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Archivo, Inter } from "next/font/google";
import "./globals.css";

const display = Archivo({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
  preload: false, // every weight/style is still available; files load only when a page really uses them
});

const body = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
  display: "swap",
  preload: false, // every weight/style is still available; files load only when a page really uses them
});

export const metadata: Metadata = {
  title: "Louis Electronics Ltd · Smart POS & Inventory System",
  description:
    "Offline-first Point of Sale, Inventory and Business Management for Louis Electronics Ltd · Fundong Commercial Street.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body className="bg-[color:var(--page)] text-[color:var(--ink)] dark:bg-[color:var(--page-dark)] dark:text-[color:var(--ink-dark)] antialiased font-body">{children}</body>
    </html>
  );
}
