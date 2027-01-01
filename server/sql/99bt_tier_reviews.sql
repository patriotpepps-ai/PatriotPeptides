-- Jan 1 2027 (Jeff): moving up or down. On the 1st, last month is checked for everyone on the NEW program (Sergeant, Captain, General).
-- Requirements missed: they move to the tier below. Met: their page asks if they want to stay or jump to the next tier (first 10 days of the month).
-- People on the old terms, paused people, Recruits and Special Ops are never touched. Jeff can undo any move in the owner app.
create table if not exists public.ppu_tier_reviews (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.ppu_partners(id) on delete cascade,
  month date not null,
  tier integer not null,
  new_tier integer not null,
  result text not null check (result in ('down', 'ask', 'top')),
  spend numeric not null, need_spend numeric not null, unpaid numeric not null default 0,
  tests integer not null, need_tests integer not null,
  answer text check (answer in ('stay', 'up')), answered_at timestamptz,
  undone_at timestamptz,
  created_at timestamptz not null default now(),
  unique (partner_id, month));
alter table public.ppu_tier_reviews enable row level security;
revoke all on public.ppu_tier_reviews from anon, authenticated;
grant select on public.ppu_tier_reviews to authenticated;
drop policy if exists "owner reads tier reviews" on public.ppu_tier_reviews;
create policy "owner reads tier reviews" on public.ppu_tier_reviews for select to authenticated using ((select public.ppu_is_owner()));

-- One person's month: paid product (same counting as ppu_partner_stats) and lab tests joined.
-- The test requirement is never more than the tests they could actually have joined that month.
create or replace function public.ppu_tier_month(p_partner uuid, p_month date)
returns table(spend numeric, unpaid numeric, need_spend numeric, tests integer, need_tests integer, rule_tests integer)
language plpgsql stable security definer set search_path to '' as $$
declare p public.ppu_partners; a timestamptz := p_month::timestamp at time zone 'America/Los_Angeles'; b timestamptz := (p_month + interval '1 month') at time zone 'America/Los_Angeles';
  ta timestamptz := p_month::timestamp at time zone 'America/Chicago'; tb timestamptz := (p_month + interval '1 month') at time zone 'America/Chicago'; offered integer;
begin
  select * into p from public.ppu_partners where id = p_partner;
  need_spend := case p.tier when 2 then 750 when 3 then 1500 when 4 then 2500 else 0 end;
  rule_tests := case p.tier when 2 then 2 when 3 then 4 when 4 then 6 else 0 end;
  select coalesce(sum(i.line_total) filter (where lower(coalesce(o.payment_status, '')) = 'paid'), 0), coalesce(sum(i.line_total) filter (where lower(coalesce(o.payment_status, '')) <> 'paid'), 0)
    into spend, unpaid
    from public.orders o join public.order_items i on i.order_id = o.id
   where o.customer_id = p.user_id and o.storefront = 'partner_portal' and o.created_at >= a and o.created_at < b
     and lower(coalesce(o.order_status, o.status, '')) not in ('cancelled', 'canceled', 'rejected', 'refunded')
     and lower(coalesce(o.payment_status, '')) not in ('refunded', 'cancelled', 'canceled', 'rejected')
     and (p.tier <> 2 or (i.product_name !~* '(water|\m(bac|str|aa)-w\M)' and coalesce(i.product_strength, '') !~* '(^|· )each$'));
  select count(*) into tests from public.ppu_test_members m where m.partner_id = p.id and m.joined_at >= ta and m.joined_at < tb;
  select count(*) into offered from public.ppu_tests t left join public.ppu_test_members m on m.test_id = t.id and m.partner_id = p.id
   where t.status <> 'cancelled' and t.created_at < tb and (t.created_at >= ta or t.join_by >= ta)
     and (m.test_id is null or m.joined_at >= ta)
     and (m.test_id is not null or ((t.join_by is null or p.joined_at is null or t.join_by > p.joined_at) and (t.max_spots is null or bp.test_people(t.id) < t.max_spots)));
  need_tests := least(rule_tests, greatest(offered, tests));
  return next;
end $$;

-- Changes a tier and keeps the kits they already added to open group orders, at the new tier's prices.
create or replace function public.ppu_tier_move(p_partner uuid, p_to integer) returns void
language plpgsql security definer set search_path to '' as $$
begin
  update public.ppu_partners set tier = p_to, updated_at = now() where id = p_partner;
  update public.ppu_group_lines l set price_id = n.id
    from public.ppu_partner_prices o, public.ppu_partner_prices n, public.ppu_group_orders g
   where l.partner_id = p_partner and o.id = l.price_id and g.id = l.group_id and g.status = 'open'
     and n.tier = p_to and n.active and o.tier <> p_to and n.sku = o.sku and n.pack is not distinct from o.pack;
end $$;

create or replace function public.ppu_tier_alert(p_title text, p_body text) returns void
language plpgsql security definer set search_path to '' as $$
declare hk text;
begin
  insert into public.pst_inbox (user_id, role, kind, title, body, url) values (null, 'owner', 'reminder', left(p_title, 160), left(p_body, 400), 'owner.html#partners');
  select value into hk from public.pst_app_secrets where key = 'hook_key';
  perform net.http_post(url := 'https://aoovvhbjugmqevwvekku.supabase.co/functions/v1/ppu-owner-push',
    body := jsonb_build_object('field', 'referrals', 'title', left(p_title, 160), 'body', left(p_body, 400), 'url', 'owner.html#partners', 'tag', 'tier-' || left(md5(p_title || p_body), 8)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-key', coalesce(hk, '')), timeout_milliseconds := 8000);
exception when others then raise warning 'tier alert skipped: %', sqlerrm;
end $$;

create or replace function public.ppu_tier_review_run(p_month date default null) returns integer
language plpgsql security definer set search_path to '' as $$
declare v_m date := coalesce(p_month, (date_trunc('month', now() at time zone 'America/Los_Angeles') - interval '1 month')::date); p public.ppu_partners; s record;
  v_to integer; v_res text; n integer := 0; txt text[] := '{}'; v_was text; v_now text; v_mon text := to_char(v_m, 'FMMonth');
begin
  for p in select * from public.ppu_partners where status = 'active' and not old_terms and tier in (2, 3, 4) and user_id is not null and joined_at is not null
             and joined_at < (v_m + interval '1 month') at time zone 'America/Los_Angeles' order by name for update loop
    if exists (select 1 from public.ppu_tier_reviews r where r.partner_id = p.id and r.month = v_m) then continue; end if;
    begin
      select * into s from public.ppu_tier_month(p.id, v_m);
      v_was := public.ppu_tier_name(p.id);
      if s.spend >= s.need_spend and s.tests >= s.need_tests then v_res := case when p.tier = 4 then 'top' else 'ask' end; v_to := p.tier;
      else v_res := 'down'; v_to := p.tier - 1; end if;
      insert into public.ppu_tier_reviews (partner_id, month, tier, new_tier, result, spend, need_spend, unpaid, tests, need_tests)
        values (p.id, v_m, p.tier, v_to, v_res, s.spend, s.need_spend, s.unpaid, s.tests, s.need_tests);
      if v_res = 'down' then
        perform public.ppu_tier_move(p.id, v_to); v_now := public.ppu_tier_name(p.id);
        insert into public.pst_inbox (user_id, role, kind, title, body, url) values (p.user_id, 'customer', 'reminder', 'Your tier is now ' || v_now, v_mon || ' came in under the ' || v_was || ' requirements. Open your partner page for details.', 'vendor.html');
        txt := txt || (coalesce(p.name, p.email) || ' moved down to ' || v_now || case when v_to = 1 and coalesce(p.discount_code, '') = '' then ' (needs a code)' else '' end || case when s.unpaid > 0 then ' (has unpaid orders)' else '' end);
      elsif v_res = 'ask' then
        insert into public.pst_inbox (user_id, role, kind, title, body, url) values (p.user_id, 'customer', 'reminder', 'You met your ' || v_mon || ' requirements', 'Stay a ' || v_was || ' or jump up to the next tier? Open your partner page to choose.', 'vendor.html');
        txt := txt || (coalesce(p.name, p.email) || ' was asked about moving up');
      end if;
      n := n + 1;
    exception when others then raise warning 'tier review skipped for %: %', p.id, sqlerrm;
    end;
  end loop;
  if cardinality(txt) > 0 then perform public.ppu_tier_alert('Partner tiers for ' || v_mon, array_to_string(txt, '. ') || '.'); end if;
  return n;
end $$;

-- The partner's own page: this month so far, plus last month's result while it matters.
create or replace function public.ppu_tier_review_mine() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare p public.ppu_partners; r public.ppu_tier_reviews; s record; v_cur date := date_trunc('month', now() at time zone 'America/Los_Angeles')::date; nt public.ppu_partner_tiers; v_open boolean;
begin
  select * into p from public.ppu_partners where user_id = auth.uid() and status = 'active' limit 1;
  if p.id is null or p.old_terms then return null; end if;
  select * into r from public.ppu_tier_reviews where partner_id = p.id and month = (v_cur - interval '1 month')::date and undone_at is null;
  select * into s from public.ppu_tier_month(p.id, v_cur);
  v_open := r.result = 'ask' and r.answer is null and p.tier = r.tier and now() < (v_cur + 10)::timestamp at time zone 'America/Los_Angeles';
  select * into nt from public.ppu_partner_tiers where id = r.tier + 1;
  return jsonb_build_object('tests', s.tests, 'rule_tests', s.rule_tests,
    'review', case when r.id is null then null else jsonb_build_object('id', r.id, 'month', to_char(r.month, 'FMMonth'), 'result', r.result, 'open', coalesce(v_open, false), 'answer', r.answer,
      'here', p.tier = r.new_tier, 'from', (select coalesce(new_name, name) from public.ppu_partner_tiers where id = r.tier), 'to', (select coalesce(new_name, name) from public.ppu_partner_tiers where id = r.new_tier),
      'spend', r.spend, 'need_spend', r.need_spend, 'tests', r.tests, 'need_tests', r.need_tests, 'by', to_char(v_cur + 9, 'FMMonth FMDD'),
      'next', case when r.result = 'ask' then jsonb_build_object('name', coalesce(nt.new_name, nt.name), 'ship', nt.ship_fee, 'spend', case nt.id when 3 then 1500 when 4 then 2500 end, 'tests', case nt.id when 3 then 4 when 4 then 6 end) end) end);
end $$;

create or replace function public.ppu_tier_review_answer(p_id uuid, p_up boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare p public.ppu_partners; r public.ppu_tier_reviews; v_cur date := date_trunc('month', now() at time zone 'America/Los_Angeles')::date;
begin
  select * into p from public.ppu_partners where user_id = auth.uid() and status = 'active' and not old_terms limit 1 for update;
  select * into r from public.ppu_tier_reviews where id = p_id and partner_id = p.id for update;
  if p.id is null or r.id is null then raise exception 'This choice isn''t on your account.' using errcode = 'P0001'; end if;
  if p_up is null or r.result <> 'ask' or r.answer is not null or r.undone_at is not null or p.tier <> r.tier or r.month <> (v_cur - interval '1 month')::date
     or now() >= (v_cur + 10)::timestamp at time zone 'America/Los_Angeles' then raise exception 'This choice is closed. Contact Jeff if you want to change tiers.' using errcode = 'P0001'; end if;
  update public.ppu_tier_reviews set answer = case when p_up then 'up' else 'stay' end, answered_at = now(), new_tier = case when p_up then tier + 1 else tier end where id = r.id;
  if p_up then perform public.ppu_tier_move(p.id, r.tier + 1); end if;
  perform public.ppu_tier_alert(coalesce(p.name, p.email) || case when p_up then ' moved up to ' else ' is staying a ' end || public.ppu_tier_name(p.id), 'They met last month''s requirements and picked this on their partner page.');
  return jsonb_build_object('ok', true, 'tier_name', public.ppu_tier_name(p.id));
end $$;

-- Owner app: this month so far for everyone on the new program, and the last two months' results.
create or replace function public.ppu_tier_reviews_owner() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'now', coalesce((select jsonb_object_agg(p.id, jsonb_build_object('tests', s.tests, 'rule_tests', s.rule_tests)) from public.ppu_partners p cross join lateral public.ppu_tier_month(p.id, date_trunc('month', now() at time zone 'America/Los_Angeles')::date) s
      where p.status = 'active' and not p.old_terms and p.tier in (2, 3, 4)), '{}'::jsonb),
    'reviews', coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('name', coalesce(p.name, p.email), 'month_name', to_char(r.month, 'FMMonth'), 'can_undo', r.undone_at is null and r.new_tier <> r.tier and p.tier = r.new_tier and not p.old_terms) order by r.month desc, p.name)
      from public.ppu_tier_reviews r join public.ppu_partners p on p.id = r.partner_id where r.month >= (date_trunc('month', now() at time zone 'America/Los_Angeles') - interval '2 months')::date), '[]'::jsonb));
end $$;

create or replace function public.ppu_tier_review_undo(p_id uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare r public.ppu_tier_reviews; v_t integer;
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = '42501'; end if;
  select * into r from public.ppu_tier_reviews where id = p_id for update;
  select tier into v_t from public.ppu_partners where id = r.partner_id for update;
  if r.id is null or r.undone_at is not null or r.new_tier = r.tier or v_t is distinct from r.new_tier then raise exception 'There is nothing to undo here. Their tier has changed since.' using errcode = 'P0001'; end if;
  perform public.ppu_tier_move(r.partner_id, r.tier);
  update public.ppu_tier_reviews set undone_at = now() where id = r.id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.ppu_tier_month(uuid, date), public.ppu_tier_move(uuid, integer), public.ppu_tier_alert(text, text), public.ppu_tier_review_run(date) from public, anon, authenticated;
revoke all on function public.ppu_tier_review_mine(), public.ppu_tier_review_answer(uuid, boolean), public.ppu_tier_reviews_owner(), public.ppu_tier_review_undo(uuid) from public, anon;
grant execute on function public.ppu_tier_review_mine(), public.ppu_tier_review_answer(uuid, boolean), public.ppu_tier_reviews_owner(), public.ppu_tier_review_undo(uuid) to authenticated;

-- 1:10 or 2:10 AM Pacific on the 1st. The 2nd and 3rd only catch anyone missed; nobody is checked twice for the same month.
select cron.schedule('ppu-tier-reviews', '10 9 1-3 * *', 'select public.ppu_tier_review_run()');
