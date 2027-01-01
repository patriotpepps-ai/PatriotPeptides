-- Jan 1 2027 audit (Jeff: "make sure everything's secure", "make sure the insights is working properly")
-- 1. Public feeds are for reading only. The comparison-site feed could also be written through.
revoke insert, update, delete, truncate, references, trigger on public.pepseekr_catalog_feed from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.catalog_listing from anon, authenticated;
revoke all on public.pf_secrets from anon, authenticated;
revoke execute on function public.deduct_inventory_for_order(uuid) from public, anon;

-- 2. An order a shopper sends in always starts as new and unpaid, whatever their browser says.
--    Runs as the caller: server functions (partner, group, custom, subscription orders) and owners are left alone.
create or replace function public.ppu_shopper_order_start() returns trigger language plpgsql set search_path to '' as $$
begin
  if current_user not in ('anon', 'authenticated') or public.is_pst_admin() then return new; end if;
  new.status := 'pending'; new.order_status := 'pending'; new.payment_status := 'pending';
  new.store_credit_applied := 0; -- credit is taken afterwards by pst_redeem_store_credit
  new.refund_number := null; new.refund_status := null; new.refund_reason := null; new.refund_amount := 0; new.refund_requested_at := null; new.refund_issued_at := null;
  new.admin_notes := null; new.admin_note := null; new.last_admin_actor := null; new.last_admin_actor_email := null;
  new.tracking_number := null; new.tracking_carrier := null; new.shipping_carrier := null; new.shipped_at := null; new.shipping_email_sent_at := null;
  new.inventory_deducted := false; new.inventory_deducted_at := null; new.inventory_restored := false; new.inventory_restored_at := null;
  new.payment_deadline_extended_at := null; new.price_checked_at := null; new.package_check := null;
  new.is_custom := false; new.custom_message := null;
  return new;
end $$;
revoke execute on function public.ppu_shopper_order_start() from public, anon, authenticated;
drop trigger if exists aa_shopper_order_start on public.orders;
create trigger aa_shopper_order_start before insert on public.orders for each row execute function public.ppu_shopper_order_start();

-- 3. Insights counts days in store time (Pacific), like the rest of the screen. Before, days were cut at 4 PM Pacific, so evening
--    orders landed on the next day and were missing from "Today". Also hands back which visitors had been here before.
do $do$
declare d text := pg_get_functiondef('public.pst_insights(date,date)'::regprocedure);
begin
  if d like '%America/Los_Angeles%' then return; end if;
  d := replace(d, 'a timestamptz := p_from::timestamptz; b timestamptz := (p_to + 1)::timestamptz;',
    'a timestamptz := p_from::timestamp at time zone ''America/Los_Angeles''; b timestamptz := (p_to + 1)::timestamp at time zone ''America/Los_Angeles'';');
  d := replace(d, 'select at::date d,', 'select (at at time zone ''America/Los_Angeles'')::date d,');
  d := replace(d, 'select created_at::date d,', 'select (created_at at time zone ''America/Los_Angeles'')::date d,');
  d := replace(d, '''sessions'', (select count(distinct session) from ev),' || E'\n      ''page_views''',
    '''seen_before'', (select coalesce(jsonb_agg(v), ''[]'') from (select distinct visitor v from ev) q where exists (select 1 from public.pst_web_events e where e.visitor = q.v and e.at < a)),' || E'\n      ''sessions'', (select count(distinct session) from ev),\n      ''page_views''');
  if d not like '%seen_before%' or (length(d) - length(replace(d, 'America/Los_Angeles', ''))) / 19 <> 4 then raise exception 'pst_insights did not match'; end if;
  execute d;
end $do$;

-- 4. Insights looks visitors up by their device id all day long
create index if not exists pst_web_events_visitor_at on public.pst_web_events (visitor, at desc);
