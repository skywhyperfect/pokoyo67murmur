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
