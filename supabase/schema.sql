-- Run once in the Supabase SQL editor.
-- Each row is one log event from one device. Counts are sums of deltas, so devices never overwrite each other.
create table if not exists public.events (
  seq bigint generated always as identity primary key, -- pull cursor
  id uuid not null unique,                              -- created on the device; makes pushes idempotent
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  part text not null,
  color int not null,
  delta int not null check (delta <> 0),
  device text not null,
  at bigint not null,                                   -- device time, ms since epoch
  created_at timestamptz not null default now()
);
create index if not exists events_user_seq on public.events (user_id, seq);

alter table public.events enable row level security;
create policy "read own events" on public.events for select to authenticated using (user_id = (select auth.uid()));
create policy "add own events" on public.events for insert to authenticated with check (user_id = (select auth.uid()));
grant select, insert on public.events to authenticated;

-- Live updates between phone and PC
alter publication supabase_realtime add table public.events;
