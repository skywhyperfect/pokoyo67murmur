"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "kk" | "ru";

const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: "ru", setLang: () => {} });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>("ru");
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return <LangContext.Provider value={{ lang, setLang }}>{children}</LangContext.Provider>;
}

/** t("қазақша", "по-русски") — текст на выбранном языке. */
export function useLang() {
  const { lang, setLang } = useContext(LangContext);
  const t = (kk: string, ru: string) => (lang === "kk" ? kk : ru);
  return { lang, setLang, t };
}
