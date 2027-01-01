-- 99bq (Dec 31 2026, Jeff): people on the new program pay a set amount more per kit on both price lists (ppu_partner_settings.new_kit_add, set by the owner).
-- PP-BAC-W, PP-AA-W, PP-STR-W and anything sold each (pens, cartridges) stay the same. Old terms = no change.
alter table public.ppu_partner_settings add column if not exists new_kit_add numeric not null default 0 check (new_kit_add between 0 and 500);

create or replace function public.ppu_kit_add(p_old boolean, p_name text, p_pack integer) returns numeric
language sql stable security definer set search_path to '' as $f$
  select case when coalesce(p_old, false) or coalesce(p_pack, 10) <= 1 or btrim(coalesce(p_name, '')) ~* '^(PP-)?(BAC|AA|STR)-W$' then 0
    else coalesce((select s.new_kit_add from public.ppu_partner_settings s where s.id = 1), 0) end $f$;
revoke all on function public.ppu_kit_add(boolean, text, integer) from public, anon, authenticated;

create or replace function public.ppu_price_add(p_partner uuid, p_name text, p_pack integer) returns numeric
language sql stable security definer set search_path to '' as $f$
  select public.ppu_kit_add((select p.old_terms from public.ppu_partners p where p.id = p_partner), p_name, p_pack) $f$;
revoke all on function public.ppu_price_add(uuid, text, integer) from public, anon, authenticated;

-- the signed-in partner's own list; the owner can ask for a person's list, or a tier's new-program list
create or replace function public.ppu_price_list(p_user uuid default null, p_tier integer default null)
returns table (id uuid, sku text, name text, amount text, price numeric, sort integer, pack integer, product_key text, tier integer)
language plpgsql stable security definer set search_path to '' as $f$
declare v_tier integer; v_old boolean := false;
begin
  if (p_user is not null or p_tier is not null) and not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = '42501'; end if;
  if p_tier is not null then v_tier := p_tier;
  else select p.tier, p.old_terms into v_tier, v_old from public.ppu_partners p where p.user_id = coalesce(p_user, auth.uid()) and p.status = 'active' limit 1;
  end if;
  if v_tier is null then return; end if;
  return query select r.id, r.sku, r.name, r.amount, r.price + public.ppu_kit_add(v_old, r.name, r.pack::integer), r.sort::integer, r.pack::integer, r.product_key, r.tier::integer
    from public.ppu_partner_prices r where r.tier = v_tier and r.active order by r.sort, r.name;
end $f$;
revoke all on function public.ppu_price_list(uuid, integer) from public, anon;
grant execute on function public.ppu_price_list(uuid, integer) to authenticated;

-- what one group order line costs that person, read as a column of ppu_group_lines
create or replace function public.unit_price(l public.ppu_group_lines) returns numeric
language sql stable security definer set search_path to '' as $f$
  select r.price + public.ppu_price_add(l.partner_id, r.name, r.pack::integer) from public.ppu_partner_prices r
   where r.id = l.price_id and (public.ppu_is_owner() or auth.role() = 'service_role'
     or exists (select 1 from public.ppu_partners p where p.id = l.partner_id and p.user_id = auth.uid())) $f$;
revoke all on function public.unit_price(public.ppu_group_lines) from public, anon;
grant execute on function public.unit_price(public.ppu_group_lines) to authenticated, service_role;

-- only people on the old terms read the list straight from the table; new people get theirs from ppu_price_list
create or replace function public.ppu_partner_old_terms(p_uid uuid) returns boolean
language sql stable security definer set search_path to '' as $f$
  select coalesce((select p.old_terms from public.ppu_partners p where p.user_id = p_uid and p.status = 'active' limit 1), false) $f$;
revoke all on function public.ppu_partner_old_terms(uuid) from public, anon;
grant execute on function public.ppu_partner_old_terms(uuid) to authenticated;
drop policy if exists "partner reads own tier prices" on public.ppu_partner_prices;
create policy "partner reads own tier prices" on public.ppu_partner_prices for select to authenticated
  using (active and tier = public.ppu_partner_tier_for((select auth.uid())) and public.ppu_partner_old_terms((select auth.uid())));

do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.ppu_group_mine()'::regprocedure);
  n := replace(d, '''price'', pr.price)', '''price'', pr.price + public.ppu_price_add(me.id, pr.name, pr.pack::integer))');
  if n = d then raise exception 'ppu_group_mine did not match'; end if; execute n;

  d := pg_get_functiondef('public.ppu_group_notify_owner(uuid,uuid,text)'::regprocedure);
  n := replace(d, 'sum(pr.price * gl.qty)', 'sum((pr.price + public.ppu_price_add(pt.id, pr.name, pr.pack::integer)) * gl.qty)');
  if n = d then raise exception 'ppu_group_notify_owner did not match'; end if; execute n;

  d := pg_get_functiondef('public.ppu_group_submit(uuid)'::regprocedure);
  n := replace(d, 'sum(round(pr.price * gl.qty, 2))', 'sum(round((pr.price + public.ppu_price_add(m.partner_id, pr.name, pr.pack::integer)) * gl.qty, 2))');
  n := replace(n, 'for l in select gl.qty, pr.* from', 'for l in select gl.qty, pr.price + public.ppu_price_add(m.partner_id, pr.name, pr.pack::integer) as their_price, pr.* from');
  n := replace(n, 'l.qty, l.price, round(l.price * l.qty, 2)', 'l.qty, l.their_price, round(l.their_price * l.qty, 2)');
  if n !~ 'sum\(round\(\(pr\.price' or n !~ 'as their_price' or n !~ 'l\.qty, l\.their_price' then raise exception 'ppu_group_submit did not match'; end if; execute n;

  d := pg_get_functiondef('public.ppu_partner_place_order(jsonb,text,text,boolean,text,text)'::regprocedure);
  n := replace(d, 'v_sub := v_sub + round(pr.price * v_q, 2);', 'pr.price := pr.price + public.ppu_price_add(v.id, pr.name, pr.pack::integer);' || chr(10) || '    v_sub := v_sub + round(pr.price * v_q, 2);');
  n := replace(n, 'v_q := l.q;' , 'pr.price := pr.price + public.ppu_price_add(v.id, pr.name, pr.pack::integer); v_q := l.q;');
  if (length(n) - length(replace(n, 'ppu_price_add', ''))) / 13 <> 2 then raise exception 'ppu_partner_place_order did not match'; end if; execute n;
end $$;

-- Partner minimum on the new program is $750 a month in product (was 6 kits). PP-BAC-W, PP-AA-W and items sold each still don't count for Partners.
-- Old terms stay 5 kits / $1,000. minimum_kits is now only set for people who go by kits.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.ppu_partner_stats()'::regprocedure);
  n := replace(d, 'as kits_l,', 'as kits_l,' || chr(10) ||
    '      coalesce(sum(i.line_total) filter (where o.created_at at time zone ''America/Los_Angeles'' >= (select cur from b) and i.product_name !~* ''(water|\m(bac|str|aa)-w\M)'' and coalesce(i.product_strength, '''') !~* ''(^|· )each$''), 0) as prod_m,' || chr(10) ||
    '      coalesce(sum(i.line_total) filter (where o.created_at at time zone ''America/Los_Angeles'' >= (select prev from b) and o.created_at at time zone ''America/Los_Angeles'' < (select cur from b) and i.product_name !~* ''(water|\m(bac|str|aa)-w\M)'' and coalesce(i.product_strength, '''') !~* ''(^|· )each$''), 0) as prod_l,');
  n := replace(n, 'coalesce(v.kits_m, 0), coalesce(v.spend_m, 0), coalesce(v.kits_l, 0), coalesce(v.spend_l, 0),',
    'coalesce(v.kits_m, 0), coalesce(case when pt.tier = 2 and not pt.old_terms then v.prod_m else v.spend_m end, 0), coalesce(v.kits_l, 0), coalesce(case when pt.tier = 2 and not pt.old_terms then v.prod_l else v.spend_l end, 0),');
  n := replace(n, 'case when pt.tier = 2 then case when pt.old_terms then 5 else 6 end end, case when pt.tier = 3 then case when pt.old_terms then 1000::numeric else 1500 end end,',
    'case when pt.tier = 2 and pt.old_terms then 5 end, case when pt.tier = 3 then case when pt.old_terms then 1000::numeric else 1500 end when pt.tier = 2 and not pt.old_terms then 750 end,');
  n := replace(n, 'when 2 then coalesce(v.kits_m, 0) < case when pt.old_terms then 5 else 6 end', 'when 2 then case when pt.old_terms then coalesce(v.kits_m, 0) < 5 else coalesce(v.prod_m, 0) < 750 end');
  n := replace(n, 'when 2 then coalesce(v.kits_l, 0) < case when pt.old_terms then 5 else 6 end', 'when 2 then case when pt.old_terms then coalesce(v.kits_l, 0) < 5 else coalesce(v.prod_l, 0) < 750 end');
  if n !~ 'as prod_m' or n !~ 'then v\.prod_m' or n !~ 'then 750 end' or n !~ 'v\.prod_m, 0\) < 750' or n !~ 'v\.prod_l, 0\) < 750' or n ~ 'else 6' then raise exception 'ppu_partner_stats did not match'; end if;
  execute n;
end $$;
update public.ppu_partner_tiers set blurb = 'Partner: $750+ in product a month.', updated_at = now() where id = 2;
