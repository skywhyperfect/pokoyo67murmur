-- Сыр Сақшысы: входящие сигналы в штаб ДЧС (SOS, «я в безопасности», фото, спутник).
-- Выполнить один раз: Supabase Dashboard → SQL Editor → вставить → Run.
-- Персональных данных нет: только село, тип сигнала и текст.

create table if not exists public.incidents (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  source text not null check (source in ('satellite', 'sos', 'safe', 'photo')),
  village_id text check (char_length(village_id) <= 40),
  severity text not null check (severity in ('info', 'warn', 'danger')),
  title text not null check (char_length(title) between 1 and 200),
  detail text not null default '' check (char_length(detail) <= 600),
  lat double precision,
  lon double precision
);

create index if not exists incidents_created_at_idx on public.incidents (created_at desc);

-- RLS обязателен: таблица в схеме public доступна через Data API.
alter table public.incidents enable row level security;

-- Читать может любой (штаб на любом устройстве получает сигналы через Realtime).
grant select on public.incidents to anon, authenticated;
drop policy if exists "incidents are readable by everyone" on public.incidents;
create policy "incidents are readable by everyone"
  on public.incidents for select
  to anon, authenticated
  using (true);

-- Политик на insert/update/delete нет: из браузера писать нельзя.
-- Пишет только наш сервер (/api/incidents) секретным ключом после проверки данных.

-- Realtime: штаб видит новый сигнал сразу.
do $$ begin
  alter publication supabase_realtime add table public.incidents;
exception when duplicate_object then null;
end $$;

-- Telegram-бот @SyrSaqshysyBot: подписка жителя на оповещения своего села.
-- Храним только chat_id Telegram (нужен, чтобы прислать оповещение), село и язык. /stop удаляет запись.
create table if not exists public.tg_subscribers (
  chat_id bigint primary key,
  village_id text check (char_length(village_id) <= 40),
  lang text not null default 'kk' check (lang in ('kk', 'ru')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.tg_subscribers enable row level security;
-- Политик нет: читать и писать может только сервер (секретным ключом). Браузеру таблица недоступна.

-- Последняя обстановка, разосланная штабом: бот отвечает жителям по ней.
create table if not exists public.bot_state (
  id int primary key check (id = 1),
  scenario jsonb not null,
  sent_at timestamptz not null default now()
);
alter table public.bot_state enable row level security;

-- Подписчики WhatsApp-бота (Cloud API). Номер WhatsApp — персональные данные: в демо только номера команды
-- с их согласия; «стоп» удаляет запись. last_in — последнее входящее сообщение (окно 24 ч у Meta).
create table if not exists public.wa_subscribers (
  wa_id text primary key check (wa_id ~ '^[0-9]{6,20}$'),
  village_id text check (char_length(village_id) <= 40),
  lang text not null default 'kk' check (lang in ('kk', 'ru')),
  last_in timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.wa_subscribers enable row level security;
-- Политик нет: доступ только у сервера.
