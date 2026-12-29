-- Dec 24 2026 (Jeff): custom orders. The owner types the items, prices and shipping, can edit everything until it ships,
-- and emails the customer the total with every payment method. Items come from the shop (these take stock), from a supplier's
-- list (these don't) or are typed in. Who supplies an item and what it costs stays in ppu_custom_order_lines, owner only.
alter table public.orders add column if not exists is_custom boolean not null default false;
alter table public.orders add column if not exists custom_message text;

create table if not exists public.ppu_custom_order_lines (
  order_item_id uuid primary key references public.order_items(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  stock_key text,                 -- set = comes off the owner's own stock
  vendor_id uuid references public.vendors(id) on delete set null,
  vendor_name text, vendor_item_number text, unit_cost numeric
);
create index if not exists ppu_custom_order_lines_order on public.ppu_custom_order_lines(order_id);
alter table public.ppu_custom_order_lines enable row level security;
revoke all on public.ppu_custom_order_lines from anon, authenticated;
grant select on public.ppu_custom_order_lines to authenticated;
grant all on public.ppu_custom_order_lines to service_role;
drop policy if exists ppu_custom_lines_owner on public.ppu_custom_order_lines;
create policy ppu_custom_lines_owner on public.ppu_custom_order_lines for select to authenticated using ((select public.ppu_is_owner()));

-- one stock change, written to the stock history. p_delta < 0 takes vials, > 0 puts them back.
create or replace function public.ppu_custom_stock(p_key text, p_delta integer, p_note text) returns void
language plpgsql security definer set search_path to '' as $$
declare s public.product_inventory%rowtype;
begin
  if p_delta = 0 then return; end if;
  select * into s from public.product_inventory where product_key = p_key for update;
  if not found then raise exception 'No stock record for %.', p_key using errcode = 'P0001'; end if;
  if p_delta < 0 and coalesce(s.current_inventory, 0) < -p_delta then
    raise exception 'Not enough % % in your stock: % on hand.', s.display_name, coalesce(s.strength, ''), coalesce(s.current_inventory, 0) using errcode = 'P0001';
  end if;
  update public.product_inventory set current_inventory = coalesce(current_inventory, 0) + p_delta, updated_at = now() where id = s.id;
  insert into public.inventory_movements(product_id, product_key, movement_type, quantity_change, previous_quantity, new_quantity, admin_note, created_by, created_by_email)
  values (s.id, p_key, case when p_delta < 0 then 'sold_checkout' else 'restored_order' end, p_delta, coalesce(s.current_inventory, 0), coalesce(s.current_inventory, 0) + p_delta, p_note, auth.uid(), auth.jwt() ->> 'email');
end $$;
revoke all on function public.ppu_custom_stock(text, integer, text) from public, anon, authenticated;

create or replace function public.ppu_save_custom_order(p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid; o public.orders%rowtype; l jsonb; v_item uuid; v_keep uuid[] := '{}';
  v_sub numeric := 0; v_ship numeric; v_disc numeric; v_qty integer; v_price numeric; v_key text; v_vendor uuid; v_vname text;
  v_name text := left(btrim(coalesce(p->>'name', '')), 120); v_email text := nullif(lower(btrim(coalesce(p->>'email', ''))), '');
  v_hand boolean := p->>'delivery' = 'hand'; v_user uuid; v_num text; r record; v_new boolean; v_stock boolean;
  v_owner text := auth.jwt() ->> 'email';
begin
  if auth.uid() is null or not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = 'P0001'; end if;
  if v_name = '' then raise exception 'Type who the order is for.' using errcode = 'P0001'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That email address doesn''t look right.' using errcode = 'P0001'; end if;
  if jsonb_typeof(p->'lines') is distinct from 'array' or jsonb_array_length(p->'lines') not between 1 and 100 then raise exception 'Add at least one item.' using errcode = 'P0001'; end if;
  v_ship := case when v_hand then 0 else round((p->>'shipping')::numeric, 2) end;
  v_disc := round(coalesce(nullif(p->>'discount', '')::numeric, 0), 2);
  if v_ship is null or v_ship not between 0 and 10000 then raise exception 'Type the shipping cost (0 for free).' using errcode = 'P0001'; end if;
  for l in select value from jsonb_array_elements(p->'lines') loop
    if btrim(coalesce(l->>'name', '')) = '' then raise exception 'Every item needs a name.' using errcode = 'P0001'; end if;
    v_qty := (l->>'quantity')::integer; v_price := round((l->>'unit_price')::numeric, 2);
    if v_qty is null or v_qty not between 1 and 9999 then raise exception 'Check the quantity for %.', l->>'name' using errcode = 'P0001'; end if;
    if v_price is null or v_price not between 0 and 100000 then raise exception 'Type a price for %.', l->>'name' using errcode = 'P0001'; end if;
    v_sub := v_sub + round(v_price * v_qty, 2);
  end loop;
  if v_disc < 0 or v_disc > v_sub then raise exception 'The discount can''t be more than the items.' using errcode = 'P0001'; end if;

  -- show it in their account when that email has one
  if v_email is not null then
    select c.user_id, 'PP-C' || c.customer_number into v_user, v_num from public.customer_profiles c where lower(c.email) = v_email limit 1;
    if not found then select null, 'PP-C' || m.customer_number into v_user, v_num from public.manual_customers m where lower(m.email) = v_email limit 1; end if;
  end if;

  v_new := v_id is null;
  if v_new then
    perform set_config('ppu.partner_order', 'on', true); -- no 24-hour auto-cancel and no automatic stock hold
    insert into public.orders(customer_id, user_id, customer_number, customer_email, shipping_name, shipping_email, subtotal, shipping, tax, total,
        status, order_status, payment_status, admin_notes, storefront, is_custom, last_admin_actor, last_admin_actor_email)
    values (v_user, v_user, v_num, v_email, v_name, v_email, v_sub, v_ship, 0, v_sub - v_disc + v_ship,
        'Pending', 'pending', 'Pending', 'Custom order made in the owner app.', 'peptides', true, 'Owner', v_owner)
    returning * into o;
    perform set_config('ppu.partner_order', '', true);
    v_id := o.id;
  else
    select * into o from public.orders where id = v_id for update;
    if not found or not o.is_custom then raise exception 'That custom order wasn''t found.' using errcode = 'P0001'; end if;
    if lower(coalesce(o.order_status, '')) in ('cancelled', 'canceled', 'rejected', 'refunded', 'shipped', 'partially_shipped', 'delivered', 'complete', 'completed')
       or exists (select 1 from public.order_shipments s where s.order_id = v_id) then
      raise exception 'This order already shipped or was cancelled, so it can''t be edited.' using errcode = 'P0001';
    end if;
  end if;

  create temp table if not exists ppu_co_old(k text, q integer) on commit drop;
  truncate pg_temp.ppu_co_old;
  insert into pg_temp.ppu_co_old select c.stock_key, i.quantity from public.ppu_custom_order_lines c join public.order_items i on i.id = c.order_item_id where c.order_id = v_id and c.stock_key is not null;

  for l in select value from jsonb_array_elements(p->'lines') loop
    v_qty := (l->>'quantity')::integer; v_price := round((l->>'unit_price')::numeric, 2);
    v_key := nullif(l->>'stock_key', ''); v_vendor := null; v_vname := null;
    if v_key is null then select v.id, v.company_name into v_vendor, v_vname from public.vendors v where v.id = nullif(l->>'vendor_id', '')::uuid; end if;
    v_item := null;
    if nullif(l->>'id', '') is not null then
      update public.order_items set product_key = v_key, product_name = left(btrim(l->>'name'), 200), product_strength = nullif(left(btrim(coalesce(l->>'strength', '')), 100), ''),
          quantity = v_qty, unit_price = v_price, line_total = round(v_price * v_qty, 2)
        where id = (l->>'id')::uuid and order_id = v_id returning id into v_item;
      if v_item is null then raise exception 'This order changed somewhere else. Close it and open it again.' using errcode = 'P0001'; end if;
    else
      insert into public.order_items(order_id, product_key, product_name, product_strength, product_category, quantity, unit_price, line_total)
      values (v_id, v_key, left(btrim(l->>'name'), 200), nullif(left(btrim(coalesce(l->>'strength', '')), 100), ''), 'Custom', v_qty, v_price, round(v_price * v_qty, 2)) returning id into v_item;
    end if;
    v_keep := v_keep || v_item;
    insert into public.ppu_custom_order_lines(order_item_id, order_id, stock_key, vendor_id, vendor_name, vendor_item_number, unit_cost)
    values (v_item, v_id, v_key, v_vendor, v_vname, case when v_vendor is not null then nullif(left(l->>'vendor_item_number', 80), '') end, case when v_vendor is not null then nullif(l->>'unit_cost', '')::numeric end)
    on conflict (order_item_id) do update set stock_key = excluded.stock_key, vendor_id = excluded.vendor_id, vendor_name = excluded.vendor_name, vendor_item_number = excluded.vendor_item_number, unit_cost = excluded.unit_cost;
  end loop;
  delete from public.order_items where order_id = v_id and not (id = any(v_keep));

  for r in select k, sum(d)::integer d from (select k, q d from pg_temp.ppu_co_old
      union all select c.stock_key, -i.quantity from public.ppu_custom_order_lines c join public.order_items i on i.id = c.order_item_id where c.order_id = v_id and c.stock_key is not null) z group by k order by k loop
    perform public.ppu_custom_stock(r.k, r.d, 'Custom order ' || o.order_number);
  end loop;
  v_stock := exists (select 1 from public.ppu_custom_order_lines c where c.order_id = v_id and c.stock_key is not null);

  update public.orders set customer_id = v_user, user_id = v_user, customer_number = v_num, customer_email = v_email, shipping_name = v_name, shipping_email = v_email,
      shipping_phone = nullif(left(btrim(coalesce(p->>'phone', '')), 40), ''), shipping_address_line1 = nullif(left(btrim(coalesce(p->>'address1', '')), 200), ''),
      shipping_address_line2 = nullif(left(btrim(coalesce(p->>'address2', '')), 200), ''), shipping_city = nullif(left(btrim(coalesce(p->>'city', '')), 100), ''),
      shipping_state = nullif(left(btrim(coalesce(p->>'state', '')), 40), ''), shipping_zip = nullif(left(btrim(coalesce(p->>'zip', '')), 12), ''),
      customer_notes = 'Delivery method: ' || case when v_hand then 'Local Pickup' else 'Shipping' end, custom_message = nullif(left(btrim(coalesce(p->>'message', '')), 1000), ''),
      subtotal = v_sub, subtotal_before_discount = v_sub, discount_amount = v_disc, shipping = v_ship, total = v_sub - v_disc + v_ship,
      inventory_deducted = v_stock, inventory_restored = false, inventory_deducted_at = case when v_stock then coalesce(inventory_deducted_at, now()) end, updated_at = now()
    where id = v_id returning * into o;
  return jsonb_build_object('id', o.id, 'order_number', o.order_number, 'total', o.total, 'created', v_new);
end $$;
revoke all on function public.ppu_save_custom_order(jsonb) from public, anon;
grant execute on function public.ppu_save_custom_order(jsonb) to authenticated, service_role;

-- cancelled or refunded: unshipped vials from the owner's stock go back, once
create or replace function public.ppu_custom_restore(p_order uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare o public.orders%rowtype; r record;
begin
  select * into o from public.orders where id = p_order for update;
  if not found or not o.is_custom or not coalesce(o.inventory_deducted, false) or coalesce(o.inventory_restored, false) then return; end if;
  for r in select c.stock_key k, sum(greatest(0, i.quantity - coalesce((select sum(s.quantity) from public.order_shipment_items s where s.order_item_id = i.id), 0)))::integer q
      from public.ppu_custom_order_lines c join public.order_items i on i.id = c.order_item_id where c.order_id = p_order and c.stock_key is not null group by 1 order by 1 loop
    perform public.ppu_custom_stock(r.k, r.q, 'Put back from custom order ' || o.order_number);
  end loop;
  update public.orders set inventory_restored = true, inventory_restored_at = now() where id = p_order;
end $$;
revoke all on function public.ppu_custom_restore(uuid) from public, anon, authenticated;

create or replace function public.ppu_custom_cancelled() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if lower(coalesce(new.order_status, new.status, '')) in ('cancelled', 'canceled', 'rejected', 'refunded') then perform public.ppu_custom_restore(new.id); end if;
  return new;
end $$;
revoke all on function public.ppu_custom_cancelled() from public, anon, authenticated;
drop trigger if exists ppu_custom_cancelled on public.orders;
create trigger ppu_custom_cancelled after update of order_status, status on public.orders for each row when (new.is_custom) execute function public.ppu_custom_cancelled();

-- the owner app's "put stock back" step: custom orders use their own rule (supplier items have no stock to return)
do $do$
declare d text := pg_get_functiondef('public.restore_inventory_for_order(uuid,text)'::regprocedure); a text := E'  perform 1\n  from public.product_inventory pi';
begin
  if d like '%ppu_custom_restore%' then return; end if;
  if (length(d) - length(replace(d, a, ''))) <> length(a) then raise exception 'restore_inventory_for_order changed'; end if;
  execute replace(d, a, E'  if v_order.is_custom then\n    perform public.ppu_custom_restore(p_order_id);\n    return jsonb_build_object(''success'', true, ''message'', ''Your stock was put back.'', ''order_id'', p_order_id);\n  end if;\n\n' || a);
end $do$;
