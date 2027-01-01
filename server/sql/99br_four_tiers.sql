-- 99br (Dec 31 2026, Jeff): a fourth tier ($2,500 a month, 6 tests) and new names for the new program: Recruit, Sergeant, Captain, General.
-- People who were in before the new program (old_terms) keep the names Promoter, Partner and Vendor.
alter table public.ppu_partner_tiers add column if not exists new_name text;
insert into public.ppu_partner_tiers (id, name, blurb, has_prices) values (4, 'General', 'General: $2,500+ in product a month.', true) on conflict (id) do nothing;
update public.ppu_partner_tiers set new_name = (array['Recruit', 'Sergeant', 'Captain', 'General'])[id];
update public.ppu_partners set old_terms = true where tier = 1;
-- group order shipping goes by tier on the new program; old terms keep old_ship_fee
alter table public.ppu_partner_tiers add column if not exists ship_fee numeric not null default 0 check (ship_fee between 0 and 500);
update public.ppu_partner_tiers set ship_fee = (array[0, 25, 40, 50])[id];
create or replace function public.ppu_ship_fee_for(p_partner uuid) returns numeric
language sql stable security definer set search_path to '' as $f$
  select coalesce((select case when p.old_terms then s.old_ship_fee else t.ship_fee end
     from public.ppu_partners p join public.ppu_partner_tiers t on t.id = p.tier cross join public.ppu_partner_settings s where p.id = p_partner and s.id = 1), 25.00)::numeric $f$;
grant execute on function public.ppu_ship_fee_for(uuid) to service_role;
-- General has its own price sheet, set by the owner, and nothing is added to it per kit.
create or replace function public.ppu_price_add(p_partner uuid, p_name text, p_pack integer) returns numeric
language sql stable security definer set search_path to '' as $f$
  select public.ppu_kit_add((select p.old_terms or p.tier = 4 from public.ppu_partners p where p.id = p_partner), p_name, p_pack) $f$;
-- It starts as a copy of the tier 3 items. The owner's prices for it are set separately.
insert into public.ppu_partner_prices (tier, sku, name, amount, price, product_key, active, sort, pack)
  select 4, sku, name, amount, price, product_key, active, sort, pack from public.ppu_partner_prices where tier = 3
  and not exists (select 1 from public.ppu_partner_prices where tier = 4);

create or replace function public.ppu_tier_name(p_partner uuid) returns text
language sql stable security definer set search_path to '' as $f$
  select case when p.old_terms then t.name else coalesce(t.new_name, t.name) end from public.ppu_partners p join public.ppu_partner_tiers t on t.id = p.tier where p.id = p_partner $f$;
revoke all on function public.ppu_tier_name(uuid) from public, anon, authenticated;

alter table public.ppu_wholesale_applications drop constraint if exists ppu_wholesale_applications_wants_tier_check;
alter table public.ppu_wholesale_applications add constraint ppu_wholesale_applications_wants_tier_check check (wants_tier in (1, 2, 3, 4));

do $$
declare e record; d text; n text;
begin
  for e in select * from (values
    ('public.ppu_wholesale_apply(jsonb)', 'in (''1'', ''2'', ''3'')', 'in (''1'', ''2'', ''3'', ''4'')'),
    ('public.ppu_wholesale_apply(jsonb)', '''Wants '' || t.name', '''Wants '' || coalesce(t.new_name, t.name)'),
    ('public.ppu_wholesale_decide(uuid,boolean,integer)', 'not in (1, 2, 3)', 'not in (1, 2, 3, 4)'),
    ('public.ppu_wholesale_decide(uuid,boolean,integer)', 'set tier = p_tier,', 'set joined_at = case when tier > 1 then joined_at else now() end, old_terms = old_terms and tier > 1, tier = p_tier,'),
    ('public.ppu_gift_allowed(uuid)', 'p.tier in (2, 3)', 'p.tier in (2, 3, 4)'),
    ('public.ppu_my_partner()', '''tier_name'', v_t.name', '''tier_name'', public.ppu_tier_name(v.id)'),
    ('public.ppu_group_submit(uuid)', 'select t.name into t_name from public.ppu_partner_tiers t where t.id = m.tier;', 't_name := public.ppu_tier_name(m.partner_id);'),
    ('public.ppu_partner_place_order(jsonb,text,text,boolean,text,text)', '(select t.name from public.ppu_partner_tiers t where t.id = v.tier)', 'public.ppu_tier_name(v.id)'),
    ('public.ppu_view_as(text)', 'when ''vendor'' then 3 end', 'when ''vendor'' then 3 when ''general'' then 4 end'),
    ('public.ppu_view_as(text)', '''tier_name'', v_t.name', '''tier_name'', coalesce(v_t.new_name, v_t.name)'),
    ('public.ppu_view_as(text)', '''has_prices'', v_t.has_prices,', '''has_prices'', v_t.has_prices, ''ship_fee'', v_t.ship_fee,'),
    ('public.ppu_price_list(uuid,integer)', 'if v_tier is null then return; end if;', 'if v_tier is null then return; end if; v_old := v_old or v_tier = 4;'),
    ('public.ppu_partner_stats()', 'when pt.tier = 2 and not pt.old_terms then 750 end,', 'when pt.tier = 2 and not pt.old_terms then 750 when pt.tier = 4 then 2500 end,'),
    ('public.ppu_partner_stats()', 'when 3 then coalesce(v.spend_m, 0) <', 'when 4 then coalesce(v.spend_m, 0) < 2500 when 3 then coalesce(v.spend_m, 0) <'),
    ('public.ppu_partner_stats()', 'when 3 then coalesce(v.spend_l, 0) <', 'when 4 then coalesce(v.spend_l, 0) < 2500 when 3 then coalesce(v.spend_l, 0) <')
  ) x(f, a, b) loop
    d := pg_get_functiondef(e.f::regprocedure); n := replace(d, e.a, e.b);
    if n = d then raise exception '% did not match: %', e.f, e.a; end if; execute n;
  end loop;
  for e in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('ppu_review_credit_off', 'ppu_person') loop
    d := pg_get_functiondef(e.oid);
    n := replace(d, 'p.tier in (2, 3)', 'p.tier in (2, 3, 4)');
    n := replace(n, '(select t.name from public.ppu_partner_tiers t where t.id = p.tier)', 'public.ppu_tier_name(p.id)');
    if n = d then raise exception '% did not match', e.proname; end if; execute n;
  end loop;
end $$;
