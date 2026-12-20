-- Dec 20 2026: refer-a-friend upgrade. Idempotent. Safe to run more than once.
-- The static site works before this file is applied: checkout still records REF codes,
-- the owner report falls back to orders.ppu_code LIKE 'REF%', and credit emails can be
-- sent from the owner app once send-order-email is redeployed.
--
-- After merging: run this file in the Supabase SQL editor (live, then staging), then
-- redeploy server/functions/send-order-email (JWT verification off, same as today).

-- Keep the friend's REF code on the order even when the bag could not take $10 off
-- (older checkouts wrote ppu_code only when discount_code_amount > 0).
create or replace function public.ppu_keep_referral_code()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if new.ppu_code is null and new.discount_code is not null and upper(trim(new.discount_code)) like 'REF%' then
    new.ppu_code := trim(new.discount_code);
  end if;
  if new.ppu_code is not null and upper(trim(new.ppu_code)) like 'REF%' then
    new.ppu_code := upper(trim(new.ppu_code));
  end if;
  return new;
end;
$$;

drop trigger if exists ppu_keep_referral_code_trg on public.orders;
create trigger ppu_keep_referral_code_trg
  before insert or update of ppu_code, discount_code on public.orders
  for each row execute function public.ppu_keep_referral_code();

-- One row per paid referred order so the credit email is sent once.
create table if not exists public.ppu_referral_credit_emails (
  order_id uuid primary key,
  referrer_id uuid,
  referrer_email text,
  sent_at timestamptz not null default now()
);
alter table public.ppu_referral_credit_emails enable row level security;
drop policy if exists "owners read referral credit emails" on public.ppu_referral_credit_emails;
create policy "owners read referral credit emails" on public.ppu_referral_credit_emails
  for select to authenticated using (public.ppu_is_owner());

-- Owner report. Works with orders.ppu_code even when ppu_customer_referrals is missing.
create or replace function public.ppu_owner_referral_report()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_out jsonb;
begin
  if not public.ppu_is_owner() then
    raise exception 'Owners only' using errcode = '42501';
  end if;

  with referred as (
    select o.id, o.order_number, o.created_at, o.payment_status, o.order_status, o.status,
           o.total, o.discount_code_amount, o.customer_id, o.customer_name, o.customer_email,
           o.customer_phone, o.shipping_phone, o.shipping_address, o.shipping_address_line1,
           o.shipping_city, o.shipping_state, o.shipping_zip,
           upper(trim(o.ppu_code)) as code
      from public.orders o
     where o.ppu_code is not null and upper(trim(o.ppu_code)) like 'REF%'
  ),
  codes as (
    select distinct code from referred
  ),
  owners as (
    select c.code,
           r.customer_id as referrer_id,
           p.email as referrer_email,
           p.phone as referrer_phone,
           p.first_name, p.last_name,
           p.shipping_address, p.shipping_city, p.shipping_state, p.shipping_zip
      from codes c
      left join lateral (
        select customer_id from public.ppu_customer_referrals x
         where upper(trim(x.code)) = c.code
         limit 1
      ) r on true
      left join public.customer_profiles p on p.user_id = r.customer_id
  )
  select jsonb_build_object(
    'orders', coalesce((select jsonb_agg(to_jsonb(referred) order by created_at desc) from referred), '[]'::jsonb),
    'referrers', coalesce((select jsonb_agg(to_jsonb(owners)) from owners), '[]'::jsonb)
  ) into v_out;

  return v_out;
exception
  when undefined_table then
    -- ppu_customer_referrals has not been created yet: still return the referred orders.
    return jsonb_build_object(
      'orders', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', o.id, 'order_number', o.order_number, 'created_at', o.created_at,
          'payment_status', o.payment_status, 'total', o.total, 'code', upper(trim(o.ppu_code)),
          'customer_id', o.customer_id, 'customer_name', o.customer_name, 'customer_email', o.customer_email,
          'customer_phone', o.customer_phone, 'shipping_address', o.shipping_address,
          'shipping_city', o.shipping_city, 'shipping_state', o.shipping_state, 'shipping_zip', o.shipping_zip
        ) order by o.created_at desc)
          from public.orders o
         where o.ppu_code is not null and upper(trim(o.ppu_code)) like 'REF%'
      ), '[]'::jsonb),
      'referrers', '[]'::jsonb
    );
end;
$$;

grant execute on function public.ppu_owner_referral_report() to authenticated;

-- After this migration, price checks should allow a $10 REF discount on the full merchandise
-- subtotal (sale items and kits included). The live checker lives in Supabase; this helper
-- is what a later price-check edit can call.
create or replace function public.ppu_referral_discount_ok(p_code text, p_subtotal numeric, p_amount numeric)
returns boolean
language sql
immutable
as $$
  select case
    when p_code is null or upper(trim(p_code)) not like 'REF%' then false
    else coalesce(p_amount, 0) <= least(10, greatest(0, coalesce(p_subtotal, 0))) + 0.001
  end;
$$;

-- Owner bell + push for referral orders and landed $10 credits.
alter table public.pst_notify_prefs add column if not exists referrals boolean not null default true;

create table if not exists public.ppu_referral_owner_alerts (
  order_id uuid not null,
  kind text not null check (kind in ('placed', 'credit')),
  created_at timestamptz not null default now(),
  primary key (order_id, kind)
);
alter table public.ppu_referral_owner_alerts enable row level security;
drop policy if exists "owners read referral owner alerts" on public.ppu_referral_owner_alerts;
create policy "owners read referral owner alerts" on public.ppu_referral_owner_alerts
  for select to authenticated using (public.ppu_is_owner());

create or replace function public.ppu_referral_notify_owner(p_order uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  o public.orders;
  v_title text;
  v_body text;
  hk text;
begin
  if p_kind not in ('placed', 'credit') then return; end if;
  select * into o from public.orders where id = p_order;
  if o.id is null or o.ppu_code is null or upper(trim(o.ppu_code)) not like 'REF%' then return; end if;
  begin
    insert into public.ppu_referral_owner_alerts (order_id, kind) values (o.id, p_kind);
  exception when unique_violation then
    return;
  end;
  if p_kind = 'placed' then
    v_title := 'Referral order · ' || coalesce(o.order_number, o.id::text);
    v_body := coalesce(o.customer_name, 'A friend') || ' used ' || upper(trim(o.ppu_code)) || ' · $' || to_char(coalesce(o.total, 0), 'FM999,990.00');
  else
    v_title := 'Referral credit · $10';
    v_body := coalesce(o.customer_name, 'A friend') || '''s order ' || coalesce(o.order_number, '') || ' is paid. $10 store credit landed for the referrer.';
  end if;
  insert into public.pst_inbox (user_id, role, kind, title, body, url)
  values (null, 'owner', 'referral', left(v_title, 160), left(v_body, 400), 'owner.html#referrals');
  select value into hk from public.pst_app_secrets where key = 'hook_key';
  perform net.http_post(
    url := 'https://aoovvhbjugmqevwvekku.supabase.co/functions/v1/ppu-owner-push',
    body := jsonb_build_object('field', 'referrals', 'title', v_title, 'body', v_body, 'url', 'owner.html#referrals', 'tag', 'ref-' || p_kind || '-' || left(o.id::text, 8)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-key', coalesce(hk, '')),
    timeout_milliseconds := 8000
  );
  if p_kind = 'credit' then
    perform net.http_post(
      url := 'https://aoovvhbjugmqevwvekku.supabase.co/functions/v1/send-order-email',
      body := jsonb_build_object('type', 'referral_credit', 'action', 'referral_credit', 'order_id', o.id, 'ppu_code', o.ppu_code),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-key', coalesce(hk, '')),
      timeout_milliseconds := 12000
    );
  end if;
exception when others then
  raise warning 'referral notify skipped: %', sqlerrm;
end;
$$;

create or replace function public.ppu_referral_order_watch()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if new.ppu_code is not null and upper(trim(new.ppu_code)) like 'REF%' then
    if tg_op = 'INSERT' then
      perform public.ppu_referral_notify_owner(new.id, 'placed');
    end if;
    if lower(coalesce(new.payment_status, '')) = 'paid'
       and (tg_op = 'INSERT' or lower(coalesce(old.payment_status, '')) is distinct from 'paid') then
      perform public.ppu_referral_notify_owner(new.id, 'credit');
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists ppu_referral_order_watch_trg on public.orders;
create trigger ppu_referral_order_watch_trg
  after insert or update of payment_status, ppu_code on public.orders
  for each row execute function public.ppu_referral_order_watch();

-- Unused store credit reminders: first email after 14 days, then at most once every 30 days.
create table if not exists public.ppu_store_credit_reminders (
  customer_user_id uuid primary key,
  customer_email text,
  last_emailed_at timestamptz,
  last_balance_cents bigint,
  credit_since timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.ppu_store_credit_reminders enable row level security;
drop policy if exists "owners read credit reminders" on public.ppu_store_credit_reminders;
create policy "owners read credit reminders" on public.ppu_store_credit_reminders
  for select to authenticated using (public.ppu_is_owner());

create or replace function public.ppu_store_credit_remind_candidates()
returns table (
  customer_user_id uuid,
  customer_email text,
  first_name text,
  balance_cents bigint,
  credit_since timestamptz
)
language sql
security definer
set search_path to ''
as $$
  with bal as (
    select t.customer_user_id as uid,
           lower(max(t.customer_email)) as email,
           sum(t.amount_cents)::bigint as cents,
           min(t.created_at) filter (where t.amount_cents > 0) as since
      from public.store_credit_transactions t
     where t.customer_user_id is not null
     group by t.customer_user_id
    having sum(t.amount_cents) > 0
  )
  select b.uid, coalesce(nullif(b.email, ''), lower(p.email)), p.first_name, b.cents, b.since
    from bal b
    left join public.customer_profiles p on p.user_id = b.uid
    left join public.ppu_store_credit_reminders r on r.customer_user_id = b.uid
   where b.since is not null
     and b.since <= now() - interval '14 days'
     and coalesce(nullif(b.email, ''), p.email) is not null
     and (
       r.customer_user_id is null
       or r.last_emailed_at is null
       or r.last_emailed_at <= now() - interval '30 days'
       or (r.credit_since is not null and b.since > r.credit_since)
     );
$$;

revoke all on function public.ppu_store_credit_remind_candidates() from public, anon, authenticated;
grant execute on function public.ppu_store_credit_remind_candidates() to service_role;

create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$ begin
  if exists (select 1 from cron.job where jobname = 'ppu-store-credit-remind') then
    perform cron.unschedule('ppu-store-credit-remind');
  end if;
end $$;
select cron.schedule('ppu-store-credit-remind', '20 16 * * *', $job$
  select net.http_post(
    url := 'https://aoovvhbjugmqevwvekku.supabase.co/functions/v1/ppu-credit-remind',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-key', (select value from public.pst_app_secrets where key = 'hook_key')),
    body := '{"action":"tick"}'::jsonb,
    timeout_milliseconds := 60000
  );
$job$);
