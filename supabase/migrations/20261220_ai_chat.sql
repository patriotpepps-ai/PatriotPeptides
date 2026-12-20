-- AI chat widget (Dec 20 2026): sessions, messages, and owner-editable business hours.
-- Public visitors never read chat rows. The ppu-chat Edge Function writes with the service role.
-- Owners (active admin_users / ppu_is_owner) can read every log and update hours + enabled.
-- Widget is on by default. Jeff can still turn it off or edit hours in More → AI Chat.
-- Default hours: 6:00 AM–10:00 PM America/Los_Angeles, Sunday–Saturday.

create table if not exists public.ppu_chat_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default true,
  timezone text not null default 'America/Los_Angeles',
  hours jsonb not null default '{
    "mon": {"open": "06:00", "close": "22:00"},
    "tue": {"open": "06:00", "close": "22:00"},
    "wed": {"open": "06:00", "close": "22:00"},
    "thu": {"open": "06:00", "close": "22:00"},
    "fri": {"open": "06:00", "close": "22:00"},
    "sat": {"open": "06:00", "close": "22:00"},
    "sun": {"open": "06:00", "close": "22:00"}
  }'::jsonb,
  greeting text not null default 'Hi, I can help with orders, shipping, payments, lab reports, and product catalog questions. Patriot Peptides USA supplies compounds strictly for laboratory research use only.',
  updated_at timestamptz not null default now(),
  updated_by uuid
);

insert into public.ppu_chat_settings (id, enabled, timezone, hours) values (
  1, true, 'America/Los_Angeles',
  '{
    "mon": {"open": "06:00", "close": "22:00"},
    "tue": {"open": "06:00", "close": "22:00"},
    "wed": {"open": "06:00", "close": "22:00"},
    "thu": {"open": "06:00", "close": "22:00"},
    "fri": {"open": "06:00", "close": "22:00"},
    "sat": {"open": "06:00", "close": "22:00"},
    "sun": {"open": "06:00", "close": "22:00"}
  }'::jsonb
)
on conflict (id) do update set
  enabled = excluded.enabled,
  timezone = excluded.timezone,
  hours = excluded.hours;

create table if not exists public.ppu_chat_sessions (
  id uuid primary key default gen_random_uuid(),
  session_key text not null unique,
  visitor_name text,
  visitor_contact text,
  user_id uuid,
  ip_hash text,
  user_agent text,
  page_url text,
  escalated boolean not null default false,
  escalation_kind text check (escalation_kind is null or escalation_kind in ('live', 'offline', 'guardrail')),
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.ppu_chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.ppu_chat_sessions(id) on delete cascade,
  role text not null check (role in ('visitor', 'assistant', 'system', 'handoff')),
  content text not null check (char_length(content) between 1 and 4000),
  guardrail_triggered boolean not null default false,
  escalated boolean not null default false,
  blocked_reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.ppu_chat_rate (
  id uuid primary key default gen_random_uuid(),
  ip_hash text,
  session_key text,
  kind text not null default 'chat' check (kind in ('chat', 'handoff')),
  created_at timestamptz not null default now()
);

create index if not exists ppu_chat_sessions_last on public.ppu_chat_sessions (last_message_at desc);
create index if not exists ppu_chat_sessions_escalated on public.ppu_chat_sessions (escalated, last_message_at desc);
create index if not exists ppu_chat_sessions_ip on public.ppu_chat_sessions (ip_hash, created_at desc);
create index if not exists ppu_chat_messages_session on public.ppu_chat_messages (session_id, created_at);
create index if not exists ppu_chat_rate_ip on public.ppu_chat_rate (ip_hash, created_at desc);
create index if not exists ppu_chat_rate_session on public.ppu_chat_rate (session_key, created_at desc);
create index if not exists ppu_chat_rate_created on public.ppu_chat_rate (created_at desc);

alter table public.ppu_chat_settings enable row level security;
alter table public.ppu_chat_sessions enable row level security;
alter table public.ppu_chat_messages enable row level security;
alter table public.ppu_chat_rate enable row level security;

revoke all on table public.ppu_chat_settings from public, anon, authenticated;
revoke all on table public.ppu_chat_sessions from public, anon, authenticated;
revoke all on table public.ppu_chat_messages from public, anon, authenticated;
revoke all on table public.ppu_chat_rate from public, anon, authenticated;

grant select on table public.ppu_chat_settings to anon, authenticated;
grant select, update on table public.ppu_chat_settings to authenticated;
grant select on table public.ppu_chat_sessions to authenticated;
grant select on table public.ppu_chat_messages to authenticated;
grant select, insert, update, delete on table public.ppu_chat_settings to service_role;
grant select, insert, update, delete on table public.ppu_chat_sessions to service_role;
grant select, insert, update, delete on table public.ppu_chat_messages to service_role;
grant select, insert, update, delete on table public.ppu_chat_rate to service_role;

drop policy if exists "Anyone can read chat widget settings" on public.ppu_chat_settings;
create policy "Anyone can read chat widget settings" on public.ppu_chat_settings
  for select to anon, authenticated
  using (true);

drop policy if exists "Owners update chat widget settings" on public.ppu_chat_settings;
create policy "Owners update chat widget settings" on public.ppu_chat_settings
  for update to authenticated
  using (public.ppu_is_owner())
  with check (public.ppu_is_owner());

drop policy if exists "Owners read chat sessions" on public.ppu_chat_sessions;
create policy "Owners read chat sessions" on public.ppu_chat_sessions
  for select to authenticated
  using (public.ppu_is_owner());

drop policy if exists "Owners read chat messages" on public.ppu_chat_messages;
create policy "Owners read chat messages" on public.ppu_chat_messages
  for select to authenticated
  using (public.ppu_is_owner());

-- Rate rows stay service-role only (no anon/authenticated policies).

create or replace function public.ppu_chat_settings_touch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

revoke all on function public.ppu_chat_settings_touch() from public, anon, authenticated;
grant execute on function public.ppu_chat_settings_touch() to service_role;

drop trigger if exists ppu_chat_settings_touch_trg on public.ppu_chat_settings;
create trigger ppu_chat_settings_touch_trg
  before update on public.ppu_chat_settings
  for each row execute function public.ppu_chat_settings_touch();

comment on table public.ppu_chat_settings is 'Owner-editable AI chat widget switch and America/Los_Angeles business hours.';
comment on table public.ppu_chat_sessions is 'One row per storefront chat visitor session. Public cannot read.';
comment on table public.ppu_chat_messages is 'Chat turns, including guardrail refusals and Talk to Jeff handoffs.';
