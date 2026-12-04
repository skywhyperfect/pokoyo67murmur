@AGENTS.md

# «Сыр Сақшысы» — INNOFEST Kyzylorda 2026, AI Software

ИИ-раннее оповещение о паводках на Сырдарье. Риск считают правила, ИИ объясняет и доставляет, решает ДЧС.
**Состояние работы и что дальше — `docs/HANDOFF.md` (прочитать в начале нового чата).** Регламент — `docs/HACKATHON.md`; сценарий защиты — `PITCH.md`.

- Общение по-русски; тексты сайта kk/ru; ИИ отвечает на языке пользователя.
- Бюджет ноль: только бесплатные сервисы. Данные открытые/синтетические, без персональных.
- Кодер один (код + UI), напарник — питч. Сдача 5.12 09:00; **после 08:30 не пушить в main** (автодеплой Vercel).
- После изменений: `npx tsc --noEmit && npm run lint && npm run build`, маленькие коммиты с пушем.
- Next.js 16 (App Router), Tailwind 4: перед кодом сверяться с `node_modules/next/dist/docs/`.

## Где что
- Сёла/посты `src/data/syr.ts`; правила риска `src/lib/risk.ts`; сценарий 2018 `src/lib/replay.ts`.
- UI: `src/components/App.tsx` (каркас, Realtime) → `SpaceTab`/`HqTab`/`CitizenTab`/`About`; карта `FloodMap.tsx`.
- ИИ (Gemini, `@google/genai`, ключ в `.env.local`): `src/app/api/{alerts,whatif,satellite,photo,chat}`; цепочка моделей и `hedged` — `src/lib/gemini.ts`; запасной режим `src/lib/fallback.ts`, `src/data/sat-cache.ts`.
- Тексты/промпт/стек `src/config/site.ts`; токены дизайна `:root` в `src/app/globals.css`.
- Supabase (ref `ukwbvvfythszdkggbtoc`): таблица `incidents` (запись только `/api/incidents`), Broadcast `syr-state`; схема `supabase/schema.sql`.
