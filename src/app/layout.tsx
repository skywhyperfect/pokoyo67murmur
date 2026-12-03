import type { Metadata } from "next";
import { Unbounded, Golos_Text } from "next/font/google";
import { site } from "@/config/site";
import "./globals.css";

const display = Unbounded({ variable: "--font-display", subsets: ["latin", "cyrillic"], weight: ["500", "700"] });
const body = Golos_Text({ variable: "--font-body", subsets: ["latin", "cyrillic"] });

export const metadata: Metadata = {
  title: `${site.product} — ${site.team}`,
  description: site.description,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
