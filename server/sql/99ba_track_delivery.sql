-- 99ba (Dec 29 2026, Jeff): orders mark themselves Delivered from carrier tracking.
-- ppu_tracking keeps the last answer for each shipped box. Only the ppu-track-delivery function writes it; the owner can read it.
-- The job runs every 3 hours and only when something is out for delivery.
create table if not exists public.ppu_tracking (
  shipment_id uuid primary key references public.order_shipments(id) on delete cascade,
  order_id    uuid not null references public.orders(id) on delete cascade,
  carrier     text not null,
  status      text not null default 'UNKNOWN',
  detail      text not null default '',
  status_at   timestamptz,
  eta         timestamptz,
  error       text,
  checked_at  timestamptz not null default now()
);
create index if not exists ppu_tracking_order on public.ppu_tracking(order_id);
alter table public.ppu_tracking enable row level security;
revoke all on public.ppu_tracking from anon, authenticated;
grant select on public.ppu_tracking to authenticated;
grant all on public.ppu_tracking to service_role;
drop policy if exists ppu_tracking_owner on public.ppu_tracking;
create policy ppu_tracking_owner on public.ppu_tracking for select to authenticated using ((select public.ppu_is_owner()));

select cron.schedule('ppu-track-delivery', '23 */3 * * *', $$
  select net.http_post(url := 'https://aoovvhbjugmqevwvekku.supabase.co/functions/v1/ppu-track-delivery', body := '{"action":"tick"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-key', (select value from public.pst_app_secrets where key = 'hook_key')), timeout_milliseconds := 60000)
  where exists (select 1 from public.orders where order_status in ('shipped', 'partially_shipped')); $$);
