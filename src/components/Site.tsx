"use client";

import { LangProvider } from "@/lib/i18n";
import { App } from "./App";

export function Site() {
  return (
    <LangProvider>
      <App />
    </LangProvider>
  );
}
