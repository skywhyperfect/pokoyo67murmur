"use client";

import { useEffect, useRef, useState } from "react";
import { site } from "@/config/site";
import { useLang } from "@/lib/i18n";
import type { Scenario } from "@/lib/risk";

type Message = { role: "user" | "assistant"; content: string; error?: boolean };

export function Chat({ villageId, scenario }: { villageId?: string | null; scenario?: Scenario } = {}) {
  const { lang, t } = useLang();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [messages]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;

    const history = [...messages.filter((m) => !m.error), { role: "user" as const, content: question }];
    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setBusy(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.map(({ role, content }) => ({ role, content })), villageId, scenario }),
      });
      if (!res.body) throw new Error();

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let answer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        const errorAt = answer.indexOf("\u0000");
        setMessages([
          ...history,
          errorAt === -1
            ? { role: "assistant", content: answer }
            : { role: "assistant", content: answer.slice(errorAt + 1), error: true },
        ]);
      }
    } catch {
      setMessages([...history, { role: "assistant", content: t("Сервермен байланыс жоқ. Қайта жіберіңіз.", "Нет связи с сервером. Отправьте снова."), error: true }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="chat">
      <div ref={logRef} className="chat-log" aria-live="polite">
        {messages.length === 0 ? (
          <div className="chat-empty">
            <p>{t("Покойоға сұрақ қойыңыз — ол сіздің ауылыңыздың деректерімен жауап береді.", "Спросите Покойо — он ответит по данным вашего села.")}</p>
            <div className="chat-examples">
              {site.examples[lang].map((ex) => (
                <button key={ex} type="button" onClick={() => send(ex)}>
                  {ex}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, i) => (
            <div key={i} className={`bubble bubble-${m.role}${m.error ? " bubble-error" : ""}`}>
              {m.content || <span className="typing" aria-label={t("ЖИ жазып жатыр", "ИИ печатает")} />}
            </div>
          ))
        )}
      </div>

      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <label htmlFor="q" className="sr-only">
          {t("Сұрақ", "Вопрос")}
        </label>
        <textarea
          id="q"
          rows={1}
          value={input}
          placeholder={t("Сұрағыңызды жазыңыз…", "Напишите вопрос…")}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
        />
        <button type="submit" disabled={busy || !input.trim()}>
          {busy ? "…" : t("Сұрау", "Спросить")}
        </button>
      </form>
    </div>
  );
}
