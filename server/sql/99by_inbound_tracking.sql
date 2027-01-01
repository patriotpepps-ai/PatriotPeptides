-- Jan 1 2027 (Jeff): packages coming to him. Filled by the ppu-inbound-track function every 2 hours; only the owner can read it.
create table if not exists public.ppu_inbound_tracking (
  num text primary key, carrier text not null, label text not null default '', status text not null default 'UNKNOWN', detail text not null default '',
  place text not null default '', status_at timestamptz, eta timestamptz, error text, checked_at timestamptz not null default now(), created_at timestamptz not null default now());
alter table public.ppu_inbound_tracking enable row level security;
revoke all on public.ppu_inbound_tracking from anon, authenticated;
grant select on public.ppu_inbound_tracking to authenticated;
grant all on public.ppu_inbound_tracking to service_role;
drop policy if exists ppu_inbound_tracking_owner on public.ppu_inbound_tracking;
create policy ppu_inbound_tracking_owner on public.ppu_inbound_tracking for select to authenticated using ((select public.ppu_is_owner()));
select cron.schedule('ppu-inbound-track', '41 */2 * * *', $$
  select net.http_post(url := 'https://aoovvhbjugmqevwvekku.supabase.co/functions/v1/ppu-inbound-track', body := '{"action":"tick"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-key', (select value from public.pst_app_secrets where key = 'hook_key')), timeout_milliseconds := 60000); $$);
