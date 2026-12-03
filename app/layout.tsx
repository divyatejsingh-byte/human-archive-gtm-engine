import "./globals.css";
import type { ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";

const sans = Geist({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata = {
  title: "Human Archive GTM Engine — Autonomous BD & Partnerships Platform",
  description:
    "Autonomous BD & Partnerships Platform for Human Archive — discover hands-on workshops and labs across India, verify decision-makers, draft outreach safely, and export your shortlist.",
  icons: {
    icon: "/human-archive-logo.png",
    apple: "/human-archive-logo.png",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
