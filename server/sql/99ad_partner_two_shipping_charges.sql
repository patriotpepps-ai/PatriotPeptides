-- Dec 22 2026 (Jeff). Applied as migration partner_two_shipping_charges.
-- 1. Partner program (vendor.html): two shipping charges. ship_fee ($25) = their split of the supplier's shipping, on every order.
--    home_fee ($15) = flat rate from Jeff to them, off when "Jeff will hand deliver" is picked. Both: owner app > Partners > Prices.
--    The order's shipping is the two added up; its note names both ("supplier split $25.00 + $15.00 to you").
-- 2. Business Partners (99ac): the same charges were put there by mistake for a few hours. Taken out: shipping is one quote per order.
alter table public.ppu_partner_settings add column if not exists home_fee numeric not null default 15 check (home_fee >= 0 and home_fee <= 500);
create or replace function public.ppu_partner_home_fee() returns numeric language sql stable security definer set search_path to '' as $$
  select coalesce((select home_fee from public.ppu_partner_settings where id = 1), 15.00)::numeric $$;

do $do$
declare d text; r record;
begin
  for r in select * from (values
    ('public.ppu_partner_place_order(jsonb,text,text,boolean)', 'v_ship numeric;', 'v_ship numeric; v_split numeric; v_home numeric;'),
    ('public.ppu_partner_place_order(jsonb,text,text,boolean)', 'v_ship := case when v_hand then 0 else public.ppu_partner_ship_fee() end;', 'v_split := public.ppu_partner_ship_fee(); v_home := case when v_hand then 0 else public.ppu_partner_home_fee() end; v_ship := v_split + v_home;'),
    ('public.ppu_partner_place_order(jsonb,text,text,boolean)', $a$by Jeff · no shipping charge'$a$, $a$by Jeff · supplier split $' || trim(to_char(v_split, 'FM990.00'))$a$),
    ('public.ppu_partner_place_order(jsonb,text,text,boolean)', $a$'Shipping: flat $' || trim(to_char(v_ship, 'FM990.00'))$a$, $a$'Shipping: supplier split $' || trim(to_char(v_split, 'FM990.00')) || ' + $' || trim(to_char(v_home, 'FM990.00')) || ' to you'$a$),
    ('public.ppu_group_submit(uuid)', 'v_fee numeric;', 'v_fee numeric; v_split numeric; v_home numeric;'),
    ('public.ppu_group_submit(uuid)', 'v_fee := case when m.hand_deliver then 0 else public.ppu_partner_ship_fee() end;', 'v_split := public.ppu_partner_ship_fee(); v_home := case when m.hand_deliver then 0 else public.ppu_partner_home_fee() end; v_fee := v_split + v_home;'),
    ('public.ppu_group_submit(uuid)', $a$by Jeff · no shipping charge'$a$, $a$by Jeff · supplier split $' || trim(to_char(v_split, 'FM990.00'))$a$),
    ('public.ppu_group_submit(uuid)', $a$'Shipping: flat $' || trim(to_char(v_fee, 'FM990.00'))$a$, $a$'Shipping: supplier split $' || trim(to_char(v_split, 'FM990.00')) || ' + $' || trim(to_char(v_home, 'FM990.00')) || ' to you'$a$),
    ('bp.order_json(bp.orders,boolean)', ' + o.shipping_home', ''),
    ('public.bp_me()', $a$    'shipping', case when ok then (select jsonb_build_object('supplier', ship_supplier, 'home', ship_home) from bp.settings where id = 1) end,
$a$, ''),
    ('public.bp_save_order(uuid,jsonb,text,timestamptz)', 'city, state, zip, shipping_quote, shipping_home)', 'city, state, zip)'),
    ('public.bp_save_order(uuid,jsonb,text,timestamptz)', 'select m.user_id, m.name, m.email, m.phone, m.address1, m.address2, m.city, m.state, m.zip, s.ship_supplier, s.ship_home from bp.settings s where s.id = 1 returning', 'values (m.user_id, m.name, m.email, m.phone, m.address1, m.address2, m.city, m.state, m.zip) returning'),
    ('public.bp_admin_order(jsonb)', $a$ shipping_home = case when p ? 'shipping_home' then coalesce(round(nullif(p->>'shipping_home', '')::numeric, 2), 0) else o.shipping_home end,
   $a$, ''),
    ('public.bp_admin_settings(jsonb)', $a$    ship_supplier = case when p ? 'ship_supplier' then round(nullif(p->>'ship_supplier', '')::numeric, 2) else ship_supplier end,
    ship_home = case when p ? 'ship_home' then coalesce(round(nullif(p->>'ship_home', '')::numeric, 2), 0) else ship_home end,
$a$, '')
  ) v(fn, old, new) loop
    d := pg_get_functiondef(r.fn::regprocedure);
    if (length(d) - length(replace(d, r.old, ''))) <> length(r.old) then raise exception 'Expected this once in %: %', r.fn, r.old; end if;
    execute replace(d, r.old, r.new);
  end loop;
end $do$;

alter table bp.orders drop column if exists shipping_home;
alter table bp.settings drop column if exists ship_supplier, drop column if exists ship_home;
alter table bp.settings alter column page_intro set default 'Order straight from the Honey Pot list. Sign up once, then log in any time to order, make changes and follow your shipment.',
  alter column list_note set default 'Prices are per kit. You can change your order until we place it with Honey Pot.',
  alter column email_message set default 'Thanks for your order. You can add or remove items on your Business Partners page until we place it with Honey Pot. We''ll add your shipping quote next.';
