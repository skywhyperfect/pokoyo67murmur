import type { Metadata } from "next";
import { Geologica, Golos_Text } from "next/font/google";
import { site } from "@/config/site";
import "./globals.css";

// Обе гарнитуры проверены на казахские буквы (ә ғ қ ң ө ұ ү һ і) — они в подмножестве cyrillic-ext.
const display = Geologica({ variable: "--font-display", subsets: ["latin", "cyrillic", "cyrillic-ext"], weight: ["500", "600", "700", "800"] });
const body = Golos_Text({ variable: "--font-body", subsets: ["latin", "cyrillic", "cyrillic-ext"] });

export const metadata: Metadata = {
  title: `${site.product} — ${site.team}`,
  description: site.description.ru,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
