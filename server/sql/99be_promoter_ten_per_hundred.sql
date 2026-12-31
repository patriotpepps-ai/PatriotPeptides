-- Dec 31 2026 (Jeff): shoppers keep 10% off with a promoter's code. The promoter no longer earns that 10%.
-- They earn $10 for every $100 shoppers spend with their code, added up across orders, put into their store credit.
-- They can spend it at checkout or ask for cash back. Asking takes it off the balance right away, so it can't be used twice.
-- Spent = products after discounts, on paid orders placed from now on. Not shipping, cancelled orders or the promoter's own orders.
create table if not exists public.ppu_promoter_orders (
  order_id uuid primary key references public.orders(id) on delete cascade,
  partner_id uuid not null references public.ppu_partners(id) on delete cascade,
  spent numeric not null check (spent >= 0), created_at timestamptz not null default now()
);
create index if not exists ppu_promoter_orders_partner on public.ppu_promoter_orders(partner_id);
alter table public.ppu_promoter_orders enable row level security;
revoke all on public.ppu_promoter_orders from public, anon, authenticated;
grant all on public.ppu_promoter_orders to service_role;

alter table public.ppu_partner_settings add column if not exists promoter_start timestamptz;
update public.ppu_partner_settings set promoter_start = now() where id = 1 and promoter_start is null;

alter table public.ppu_partner_payouts add column if not exists status text not null default 'paid';
alter table public.ppu_partner_payouts drop constraint if exists ppu_partner_payouts_status_ok;
alter table public.ppu_partner_payouts add constraint ppu_partner_payouts_status_ok check (status in ('requested', 'paid'));
alter table public.ppu_partner_payouts add column if not exists pay_to text;
alter table public.ppu_partner_payouts add column if not exists user_id uuid;
create unique index if not exists ppu_partner_payouts_one_open on public.ppu_partner_payouts(partner_id) where status = 'requested';

-- one place for every number: earned, spent, what's left, and how much can be taken as cash
create or replace function public.ppu_promoter_money(p_partner uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  with p as (select * from public.ppu_partners where id = p_partner),
  s as (select coalesce(sum(spent), 0) spent, count(*) filter (where spent > 0) n from public.ppu_promoter_orders where partner_id = p_partner),
  c as (select coalesce(sum(t.amount_cents) filter (where t.reason like 'Promoter earnings%'), 0) earned, coalesce(sum(t.amount_cents), 0) bal
          from public.store_credit_transactions t, p where p.user_id is not null and t.customer_user_id = p.user_id),
  o as (select coalesce(sum(amount) filter (where status = 'paid'), 0) paid, coalesce(sum(amount) filter (where status = 'requested'), 0) asked from public.ppu_partner_payouts where partner_id = p_partner)
  select jsonb_build_object('signed_in', (select user_id is not null from p), 'spent', s.spent, 'orders', s.n, 'to_next', 100 - mod(s.spent, 100),
    'earned', case when (select user_id is null from p) then floor(s.spent / 100) * 10 else round(c.earned / 100.0, 2) end,
    'balance', round(greatest(c.bal, 0) / 100.0, 2), 'cash', round(greatest(least(c.bal / 100.0, c.earned / 100.0 - o.paid - o.asked), 0), 2),
    'paid_out', o.paid, 'asked', o.asked,
    'request', (select jsonb_build_object('id', x.id, 'amount', x.amount, 'pay_to', x.pay_to, 'at', x.created_at) from public.ppu_partner_payouts x where x.partner_id = p_partner and x.status = 'requested'))
  from s, c, o;
$$;
revoke all on function public.ppu_promoter_money(uuid) from public, anon, authenticated;

-- puts any newly earned $10s in the account (or takes them back when a counted order is cancelled or refunded, never below zero)
create or replace function public.ppu_promoter_sync(p_partner uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare p public.ppu_partners; v_want bigint; v_have bigint; v_bal bigint; v_diff bigint; v_owner uuid;
begin
  select * into p from public.ppu_partners where id = p_partner;
  if p.user_id is null then return; end if; -- waits until they sign in for the first time
  perform pg_advisory_xact_lock(hashtext(p.user_id::text)); -- same lock as spending credit at checkout
  select floor(coalesce(sum(spent), 0) / 100)::bigint * 1000 into v_want from public.ppu_promoter_orders where partner_id = p.id;
  select coalesce(sum(amount_cents) filter (where reason like 'Promoter earnings: $10%'), 0), coalesce(sum(amount_cents), 0) into v_have, v_bal
    from public.store_credit_transactions where customer_user_id = p.user_id;
  v_diff := v_want - v_have;
  if v_diff < 0 then v_diff := greatest(v_diff, -greatest(v_bal, 0)); end if;
  if v_diff = 0 then return; end if;
  select user_id into v_owner from public.admin_users where is_active and user_id is not null order by created_at limit 1;
  insert into public.store_credit_transactions (customer_user_id, customer_email, amount_cents, reason, created_by, created_by_email)
    values (p.user_id, lower(coalesce(p.email, '')), v_diff, 'Promoter earnings: $10 per $100 spent with ' || coalesce(p.discount_code, 'their code'), coalesce(v_owner, p.user_id), 'promoter program');
  if v_diff > 0 and not public.ppu_quiet_on() then
    insert into public.pst_inbox (user_id, role, kind, title, body, url)
      values (p.user_id, 'customer', 'reminder', 'You earned $' || (v_diff / 100)::text, 'Shoppers used your code. Spend it at checkout or ask for cash back.', 'vendor.html');
  end if;
end $$;
revoke all on function public.ppu_promoter_sync(uuid) from public, anon, authenticated;

create or replace function public.ppu_promoter_order_watch() returns trigger
language plpgsql security definer set search_path to '' as $$
declare p public.ppu_partners; v_old uuid; v_spent numeric; v_start timestamptz;
begin
  begin
    select partner_id into v_old from public.ppu_promoter_orders where order_id = new.id;
    if v_old is not null then select * into p from public.ppu_partners where id = v_old;
    else
      if coalesce(nullif(trim(new.ppu_code), ''), nullif(trim(new.discount_code), '')) is null then return new; end if;
      select promoter_start into v_start from public.ppu_partner_settings where id = 1;
      if v_start is null or new.created_at < v_start then return new; end if;
      select * into p from public.ppu_partners x where x.tier = 1 and x.discount_code is not null
        and lower(x.discount_code) in (lower(trim(coalesce(new.ppu_code, ''))), lower(trim(coalesce(new.discount_code, '')))) order by x.created_at limit 1;
      if p.id is null then return new; end if;
      if (p.user_id is not null and p.user_id in (new.customer_id, new.user_id))
         or lower(p.email) in (lower(coalesce(new.customer_email, '')), lower(coalesce(new.shipping_email, ''))) then return new; end if; -- their own order
    end if;
    if lower(coalesce(new.payment_status, '')) in ('paid', 'completed', 'confirmed')
       and lower(coalesce(new.order_status, '')) not in ('cancelled', 'canceled', 'rejected', 'refunded') and lower(coalesce(new.status, '')) not in ('cancelled', 'canceled', 'rejected', 'refunded')
      then v_spent := greatest(0, coalesce(new.subtotal, 0) - coalesce(new.discount_amount, 0)); else v_spent := 0; end if;
    if v_old is null and v_spent = 0 then return new; end if;
    insert into public.ppu_promoter_orders as x (order_id, partner_id, spent) values (new.id, p.id, v_spent)
      on conflict (order_id) do update set spent = excluded.spent;
    perform public.ppu_promoter_sync(p.id);
  exception when others then raise warning 'promoter earnings skipped: %', sqlerrm; -- never blocks an order
  end;
  return new;
end $$;
drop trigger if exists ppu_promoter_order_watch on public.orders;
create trigger ppu_promoter_order_watch after insert or update of payment_status, order_status, status, subtotal, discount_amount on public.orders
  for each row execute function public.ppu_promoter_order_watch();

-- first sign-in: what they earned while waiting goes in
create or replace function public.ppu_promoter_joined() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.user_id is not null and old.user_id is distinct from new.user_id then
    begin perform public.ppu_promoter_sync(new.id); exception when others then raise warning 'promoter earnings skipped: %', sqlerrm; end;
  end if;
  return new;
end $$;
drop trigger if exists ppu_promoter_joined on public.ppu_partners;
create trigger ppu_promoter_joined after update of user_id on public.ppu_partners for each row execute function public.ppu_promoter_joined();

-- every payout (asked for by the promoter or recorded by the owner) comes off the balance; deleting it puts the money back
create or replace function public.ppu_promoter_payout_guard() returns trigger
language plpgsql security definer set search_path to '' as $$
declare p public.ppu_partners; v_cash numeric; v_owner uuid;
begin
  select user_id into v_owner from public.admin_users where is_active and user_id is not null order by created_at limit 1;
  if tg_op = 'UPDATE' then
    if new.amount <> old.amount or new.partner_id <> old.partner_id or new.user_id is distinct from old.user_id then raise exception 'Delete this payout and add a new one to change the amount.' using errcode = 'P0001'; end if;
    return new;
  elsif tg_op = 'INSERT' then
    select * into p from public.ppu_partners where id = new.partner_id;
    if p.user_id is null then raise exception 'They need to sign in to their promoter page once first.' using errcode = 'P0001'; end if;
    perform pg_advisory_xact_lock(hashtext(p.user_id::text));
    new.amount := round(new.amount, 2);
    v_cash := (public.ppu_promoter_money(p.id) ->> 'cash')::numeric;
    if new.amount > v_cash then raise exception 'That is more than they have. The most is $%.', to_char(v_cash, 'FM999990.00') using errcode = 'P0001'; end if;
    new.user_id := p.user_id;
    insert into public.store_credit_transactions (customer_user_id, customer_email, amount_cents, reason, created_by, created_by_email)
      values (p.user_id, lower(coalesce(p.email, '')), -round(new.amount * 100)::bigint, 'Promoter payout ' || new.id, coalesce(auth.uid(), v_owner), 'promoter program');
    return new;
  else
    -- removing a promoter keeps their finished payouts paid; an open request goes back to their credit
    if old.user_id is not null and (old.status = 'requested' or exists (select 1 from public.ppu_partners where id = old.partner_id))
       and exists (select 1 from public.store_credit_transactions where customer_user_id = old.user_id and reason = 'Promoter payout ' || old.id) then
      insert into public.store_credit_transactions (customer_user_id, customer_email, amount_cents, reason, created_by, created_by_email)
        select customer_user_id, customer_email, -amount_cents, 'Promoter payout returned ' || old.id, coalesce(auth.uid(), v_owner), 'promoter program'
          from public.store_credit_transactions where customer_user_id = old.user_id and reason = 'Promoter payout ' || old.id limit 1;
    end if;
    return old;
  end if;
end $$;
drop trigger if exists ppu_promoter_payout_guard on public.ppu_partner_payouts;
create trigger ppu_promoter_payout_guard before insert or update or delete on public.ppu_partner_payouts for each row execute function public.ppu_promoter_payout_guard();

create or replace function public.ppu_promoter_mine() returns jsonb
language sql stable security definer set search_path to '' as $$
  select public.ppu_promoter_money(id) || jsonb_build_object('history', coalesce((select jsonb_agg(jsonb_build_object('amount', x.amount, 'kind', x.kind, 'paid_at', x.paid_at) order by x.paid_at desc, x.created_at desc)
      from public.ppu_partner_payouts x where x.partner_id = p.id and x.status = 'paid'), '[]'::jsonb))
    from public.ppu_partners p where p.user_id = auth.uid() and p.tier = 1 limit 1;
$$;
create or replace function public.ppu_promoters_owner() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_object_agg(id, public.ppu_promoter_money(id)) from public.ppu_partners where tier = 1), '{}'::jsonb);
end $$;

create or replace function public.ppu_promoter_cash_out(p_amount numeric, p_pay_to text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare p public.ppu_partners; v_to text := left(trim(coalesce(p_pay_to, '')), 120); v_amt numeric := round(p_amount, 2); v_title text; v_body text; hk text;
begin
  select * into p from public.ppu_partners where user_id = auth.uid() and tier = 1 and status = 'active' limit 1;
  if p.id is null then raise exception 'This is for promoters only.' using errcode = 'P0001'; end if;
  if v_amt is null or v_amt <= 0 then raise exception 'Enter an amount.' using errcode = 'P0001'; end if;
  if length(v_to) < 3 then raise exception 'Tell us how to pay you, like your Venmo name.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext(p.user_id::text));
  if exists (select 1 from public.ppu_partner_payouts where partner_id = p.id and status = 'requested') then raise exception 'You already have a cash back request waiting.' using errcode = 'P0001'; end if;
  if v_amt > (public.ppu_promoter_money(p.id) ->> 'cash')::numeric then raise exception 'That is more than you can take as cash.' using errcode = 'P0001'; end if;
  insert into public.ppu_partner_payouts (partner_id, amount, kind, status, pay_to) values (p.id, v_amt, 'cash', 'requested', v_to);
  begin
    v_title := 'Cash back request · $' || to_char(v_amt, 'FM999,990.00'); v_body := coalesce(p.name, p.email) || ' wants cash back. Send to: ' || v_to;
    insert into public.pst_inbox (user_id, role, kind, title, body, url) values (null, 'owner', 'referral', left(v_title, 160), left(v_body, 400), 'owner.html#partners');
    select value into hk from public.pst_app_secrets where key = 'hook_key';
    perform net.http_post(url := 'https://aoovvhbjugmqevwvekku.supabase.co/functions/v1/ppu-owner-push',
      body := jsonb_build_object('field', 'referrals', 'title', v_title, 'body', v_body, 'url', 'owner.html#partners', 'tag', 'cashback-' || left(p.id::text, 8)),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-key', coalesce(hk, '')), timeout_milliseconds := 8000);
  exception when others then raise warning 'cash back alert skipped: %', sqlerrm; end;
  return public.ppu_promoter_mine();
end $$;
create or replace function public.ppu_promoter_cash_cancel() returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  delete from public.ppu_partner_payouts x using public.ppu_partners p where p.id = x.partner_id and p.user_id = auth.uid() and x.status = 'requested';
  return public.ppu_promoter_mine();
end $$;
create or replace function public.ppu_promoter_cash_paid(p_id uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare x public.ppu_partner_payouts;
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = 'P0001'; end if;
  update public.ppu_partner_payouts set status = 'paid', paid_at = (now() at time zone 'America/Los_Angeles')::date where id = p_id and status = 'requested' returning * into x;
  if x.id is null then raise exception 'That request is no longer waiting.' using errcode = 'P0001'; end if;
  if not public.ppu_quiet_on() then
    insert into public.pst_inbox (user_id, role, kind, title, body, url) values (x.user_id, 'customer', 'reminder', 'Your cash back was sent', '$' || to_char(x.amount, 'FM999,990.00') || ' to ' || coalesce(x.pay_to, 'you') || '.', 'vendor.html');
  end if;
end $$;
revoke all on function public.ppu_promoter_mine(), public.ppu_promoters_owner(), public.ppu_promoter_cash_out(numeric, text), public.ppu_promoter_cash_cancel(), public.ppu_promoter_cash_paid(uuid) from public, anon;
grant execute on function public.ppu_promoter_mine(), public.ppu_promoters_owner(), public.ppu_promoter_cash_out(numeric, text), public.ppu_promoter_cash_cancel(), public.ppu_promoter_cash_paid(uuid) to authenticated, service_role;
revoke all on function public.ppu_promoter_order_watch(), public.ppu_promoter_joined(), public.ppu_promoter_payout_guard() from public, anon, authenticated;

-- what promoters earned the old way (the 10% shoppers saved) goes into the same account, once
insert into public.store_credit_transactions (customer_user_id, customer_email, amount_cents, reason, created_by, created_by_email)
select p.user_id, lower(p.email), round(e.amt * 100)::bigint, 'Promoter earnings carried over', coalesce((select user_id from public.admin_users where is_active and user_id is not null order by created_at limit 1), p.user_id), 'promoter program'
  from public.ppu_partners p
  cross join lateral (select sum(coalesce(o.discount_code_amount, 0)) amt from public.orders o where lower(o.ppu_code) = lower(p.discount_code) and lower(coalesce(o.payment_status, '')) = 'paid'
      and lower(coalesce(o.order_status, o.status, '')) not in ('cancelled', 'canceled', 'rejected', 'refunded')
      and o.customer_id is distinct from p.user_id and o.user_id is distinct from p.user_id and lower(p.email) not in (lower(coalesce(o.customer_email, '')), lower(coalesce(o.shipping_email, '')))) e
 where p.tier = 1 and p.user_id is not null and e.amt > 0
   and not exists (select 1 from public.store_credit_transactions t where t.customer_user_id = p.user_id and t.reason = 'Promoter earnings carried over');
