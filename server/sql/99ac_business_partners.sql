-- Business Partners (Dec 21 2026). Clean build for business-partners.html + owner app > More > Business Partners.
-- Separate from the partner program: no promoters / runners / vendors, no ppu_partner* tables, nothing shared with vendor.html.
-- Tables live in their own "bp" schema that the website cannot reach directly. Everything goes through the bp_* functions below,
-- which check who is asking. The product list starts as a COPY of the Sophia Peptides price list; editing it here never
-- changes vendor prices, purchase orders or the shop.
-- Only adds new objects (schema bp, functions public.bp_*); nothing that already existed is changed. Safe to re-run.

create schema if not exists bp;
revoke all on schema bp from public, anon, authenticated;

create table if not exists bp.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null, email text not null, phone text not null,
  address1 text not null, address2 text, city text not null, state text not null, zip text not null,
  status text not null default 'pending' check (status in ('pending','approved','paused')),
  owner_note text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists bp.products (
  id uuid primary key default gen_random_uuid(),
  sku text, name text not null, strength text, kit_size int not null default 10 check (kit_size > 0),
  price numeric(10,2) not null check (price >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create sequence if not exists bp.order_no start 1001;
create table if not exists bp.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default 'BP-' || nextval('bp.order_no'),
  user_id uuid not null references bp.members(user_id) on delete restrict,
  status text not null default 'open' check (status in ('open','placed','shipped','cancelled')), -- open = partner can still change it
  name text not null, email text not null, phone text not null,
  address1 text not null, address2 text, city text not null, state text not null, zip text not null,
  notes text,          -- from the partner
  message text,        -- from the owner, the partner sees it
  owner_note text,     -- private to the owner
  shipping_quote numeric(10,2) check (shipping_quote >= 0), -- the partner's share of the supplier's shipping; null = not quoted yet
  shipping_home numeric(10,2) not null default 0 check (shipping_home >= 0), -- from the owner to the partner
  hand_delivery boolean not null default false, -- the partner ticks this: shipping_home isn't charged
  tracking_carrier text, tracking_number text,
  placed_at timestamptz, confirm_sent_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default clock_timestamp()
);
create index if not exists bp_orders_user on bp.orders (user_id, created_at desc);
create table if not exists bp.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references bp.orders(id) on delete cascade,
  product_id uuid references bp.products(id) on delete set null,
  sku text, name text not null, strength text, kit_size int not null default 10 check (kit_size > 0),
  qty int not null check (qty between 1 and 1000),
  unit_price numeric(10,2) not null check (unit_price >= 0),
  sort int not null default 0
);
create index if not exists bp_items_order on bp.order_items (order_id);
create index if not exists bp_items_product on bp.order_items (product_id);
create table if not exists bp.settings (
  id int primary key default 1 check (id = 1),
  page_title text not null default 'Business Partners',
  page_intro text not null default 'Order straight from the Sophia Peptides list. Sign up once, then log in any time to order, make changes and follow your shipment.',
  list_note text not null default 'Prices are per kit. You can change your order until we place it with Sophia Peptides.',
  email_subject text not null default 'We got your order {order}',
  email_headline text not null default 'We got your order',
  email_message text not null default 'Thanks for your order. You can add or remove items on your Business Partners page until we place it with Sophia Peptides. Your total includes your share of the supplier''s shipping and flat rate shipping to you.',
  auto_approve boolean not null default false,
  ship_supplier numeric(10,2) default 25 check (ship_supplier >= 0), -- what a new order starts with; null = quote each one
  ship_home numeric(10,2) not null default 15 check (ship_home >= 0)
);
-- added Dec 22 2026: two shipping charges per order
alter table bp.orders add column if not exists shipping_home numeric(10,2) not null default 0 check (shipping_home >= 0);
alter table bp.orders add column if not exists hand_delivery boolean not null default false;
alter table bp.settings add column if not exists ship_supplier numeric(10,2) default 25 check (ship_supplier >= 0);
alter table bp.settings add column if not exists ship_home numeric(10,2) not null default 15 check (ship_home >= 0);
alter table bp.settings alter column email_message set default 'Thanks for your order. You can add or remove items on your Business Partners page until we place it with Sophia Peptides. Your total includes your share of the supplier''s shipping and flat rate shipping to you.';
update bp.settings set email_message = replace(email_message, 'We''ll add your shipping quote next.', 'Your total includes your share of the supplier''s shipping and flat rate shipping to you.');
insert into bp.settings (id) values (1) on conflict do nothing;

alter table bp.members enable row level security;
alter table bp.products enable row level security;
alter table bp.orders enable row level security;
alter table bp.order_items enable row level security;
alter table bp.settings enable row level security;

-- first run only: copy the Sophia Peptides list at cost
insert into bp.products (sku, name, strength, kit_size, price)
select nullif(btrim(c.vendor_item_number), ''), btrim(c.product_name), nullif(btrim(c.strength), ''), coalesce(nullif(c.kit_size, 0), 10), c.kit_cost
  from public.pst_vendor_catalog_items c join public.vendors v on v.id = c.vendor_id
 where v.company_name = 'Sophia Peptides' and c.kit_cost is not null and nullif(btrim(c.product_name), '') is not null
   and not exists (select 1 from bp.products);

/* ---------- internal helpers ---------- */
create or replace function bp.is_owner() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users a where a.user_id = auth.uid() and a.is_active) $$;

create or replace function bp.need_owner() returns void language plpgsql stable security definer set search_path = '' as $$
begin if not bp.is_owner() then raise exception 'Owners only.' using errcode = '42501'; end if; end $$;

create or replace function bp.txt(v text, lbl text, req boolean, maxlen int default 200) returns text language plpgsql immutable set search_path = '' as $$
begin
  v := nullif(btrim(v), '');
  if req and v is null then raise exception '% is required.', lbl; end if;
  if length(v) > maxlen then raise exception '% is too long.', lbl; end if;
  return v;
end $$;

create or replace function bp.order_json(o bp.orders, p_owner boolean) returns jsonb language sql stable security definer set search_path = '' as $$
  select (to_jsonb(o) - case when p_owner then '{}'::text[] else array['owner_note','user_id'] end)
    || jsonb_build_object('items', coalesce((select jsonb_agg(to_jsonb(i) - 'order_id' order by i.sort, i.name, i.strength) from bp.order_items i where i.order_id = o.id), '[]'::jsonb),
       'subtotal', coalesce((select sum(i.qty * i.unit_price) from bp.order_items i where i.order_id = o.id), 0),
       'total', coalesce((select sum(i.qty * i.unit_price) from bp.order_items i where i.order_id = o.id), 0) + coalesce(o.shipping_quote, 0) + case when o.hand_delivery then 0 else o.shipping_home end) $$;

-- a line in the owner app's bell; never blocks the partner
create or replace function bp.tell_owner(p_title text, p_body text) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.pst_inbox (user_id, role, kind, title, body, url) values (null, 'owner', 'business_partner', left(p_title, 160), left(p_body, 400), 'owner.html#bizpartners');
exception when others then raise warning 'business partner alert skipped: %', sqlerrm; end $$;

/* ---------- business partner side ---------- */
create or replace function public.bp_page() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('page_title', page_title, 'page_intro', page_intro) from bp.settings where id = 1 $$;

create or replace function public.bp_me() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m bp.members; ok boolean;
begin
  if auth.uid() is null then raise exception 'Please log in.'; end if;
  select * into m from bp.members where user_id = auth.uid();
  ok := coalesce(m.status = 'approved', false);
  return jsonb_build_object(
    'member', case when m.user_id is null then null else to_jsonb(m) - 'owner_note' - 'user_id' end,
    'list_note', (select list_note from bp.settings where id = 1),
    'shipping', case when ok then (select jsonb_build_object('supplier', ship_supplier, 'home', ship_home) from bp.settings where id = 1) end,
    'products', case when ok then coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'sku', p.sku, 'name', p.name, 'strength', p.strength, 'kit_size', p.kit_size, 'price', p.price)
        order by lower(p.name), coalesce(substring(p.strength from '\d+\.?\d*')::numeric, 0), p.strength) from bp.products p where p.active), '[]'::jsonb) else '[]'::jsonb end,
    'orders', case when ok then coalesce((select jsonb_agg(bp.order_json(o, false) order by o.created_at desc) from bp.orders o where o.user_id = m.user_id), '[]'::jsonb) else '[]'::jsonb end);
end $$;

-- sign up, and later "change my details". New sign-ups wait for the owner unless auto-approve is on.
create or replace function public.bp_save_me(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v bp.members; v_new boolean; v_email text;
begin
  select lower(email) into v_email from auth.users where id = auth.uid();
  if v_email is null then raise exception 'Please log in.'; end if;
  v.name := bp.txt(p->>'name', 'Name', true); v.phone := bp.txt(p->>'phone', 'Phone', true, 40);
  v.address1 := bp.txt(p->>'address1', 'Shipping address', true); v.address2 := bp.txt(p->>'address2', 'Apt or suite', false);
  v.city := bp.txt(p->>'city', 'City', true); v.state := bp.txt(p->>'state', 'State', true, 40); v.zip := bp.txt(p->>'zip', 'ZIP', true, 20);
  v_new := not exists (select 1 from bp.members where user_id = auth.uid());
  insert into bp.members (user_id, name, email, phone, address1, address2, city, state, zip, status)
  values (auth.uid(), v.name, v_email, v.phone, v.address1, v.address2, v.city, v.state, v.zip,
          case when (select auto_approve from bp.settings where id = 1) then 'approved' else 'pending' end)
  on conflict (user_id) do update set name = excluded.name, email = excluded.email, phone = excluded.phone, address1 = excluded.address1,
    address2 = excluded.address2, city = excluded.city, state = excluded.state, zip = excluded.zip, updated_at = now();
  if v_new then perform bp.tell_owner('Business Partner sign-up · ' || v.name, v_email || ' · ' || v.phone);
  else -- an order that isn't placed yet ships to the new details; placed orders keep theirs
    update bp.orders set name = v.name, email = v_email, phone = v.phone, address1 = v.address1, address2 = v.address2, city = v.city, state = v.state, zip = v.zip, updated_at = clock_timestamp()
     where user_id = auth.uid() and status = 'open';
  end if;
  return public.bp_me();
end $$;

-- p_order null = new order. p_lines = [{product, qty}] or [{line, qty}]; a line that isn't sent comes off the order.
-- Prices always come from the server: lines already on the order keep their price, new ones get today's.
-- p_hand null = leave hand delivery as it is.
drop function if exists public.bp_save_order(uuid, jsonb, text, timestamptz); -- replaced by the one with p_hand
create or replace function public.bp_save_order(p_order uuid, p_lines jsonb, p_notes text default null, p_seen timestamptz default null, p_hand boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m bp.members; o bp.orders; r record; pr bp.products; v_line uuid; v_keep uuid[] := '{}'; v_new boolean := p_order is null; v_total numeric; v_n int;
begin
  select * into m from bp.members where user_id = auth.uid() for update; -- one save at a time per partner
  if m.user_id is null or m.status <> 'approved' then raise exception 'Your Business Partner account isn''t approved yet.'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Add at least one item.'; end if;
  if jsonb_array_length(p_lines) > 500 then raise exception 'That order is too long.'; end if;
  if v_new then
    if exists (select 1 from bp.orders where user_id = m.user_id and status = 'open') then raise exception 'You already have an open order. Refresh the page and add to that one.'; end if;
    insert into bp.orders (user_id, name, email, phone, address1, address2, city, state, zip, shipping_quote, shipping_home)
    select m.user_id, m.name, m.email, m.phone, m.address1, m.address2, m.city, m.state, m.zip, s.ship_supplier, s.ship_home from bp.settings s where s.id = 1 returning * into o;
  else
    select * into o from bp.orders where id = p_order and user_id = m.user_id for update;
    if o.id is null then raise exception 'Order not found.'; end if;
    if o.status <> 'open' then raise exception 'This order is locked because it was already placed.'; end if;
    if p_seen is distinct from o.updated_at then raise exception 'This order changed since you opened it. Refresh the page and try again.'; end if;
  end if;
  for r in select nullif(x->>'line', '')::uuid line, nullif(x->>'product', '')::uuid product, (x->>'qty')::int qty, n from jsonb_array_elements(p_lines) with ordinality t(x, n) loop
    if r.qty is null or r.qty < 1 or r.qty > 1000 then raise exception 'Quantities must be between 1 and 1000.'; end if;
    v_line := null;
    select id into v_line from bp.order_items where order_id = o.id and (id = r.line or product_id = r.product) and not id = any (v_keep) limit 1;
    if v_line is not null then update bp.order_items set qty = r.qty where id = v_line;
    else
      select * into pr from bp.products where id = r.product and active;
      if pr.id is null then raise exception 'An item is no longer on the list. Refresh the page and try again.'; end if;
      if exists (select 1 from bp.order_items where order_id = o.id and product_id = pr.id) then raise exception 'The same item is listed twice.'; end if;
      insert into bp.order_items (order_id, product_id, sku, name, strength, kit_size, qty, unit_price, sort)
      values (o.id, pr.id, pr.sku, pr.name, pr.strength, pr.kit_size, r.qty, pr.price, r.n) returning id into v_line;
    end if;
    v_keep := v_keep || v_line;
  end loop;
  delete from bp.order_items where order_id = o.id and not id = any (v_keep);
  update bp.orders set notes = bp.txt(p_notes, 'Notes', false, 2000), hand_delivery = coalesce(p_hand, hand_delivery), updated_at = clock_timestamp() where id = o.id returning * into o;
  select sum(qty * unit_price), sum(qty) into v_total, v_n from bp.order_items where order_id = o.id;
  perform bp.tell_owner('Business Partner order ' || o.order_number || case when v_new then ' · new' else ' · changed' end, m.name || ' · ' || v_n || case when v_n = 1 then ' kit' else ' kits' end || ' · $' || to_char(v_total, 'FM999,990.00') || case when o.hand_delivery then ' · hand delivery' else '' end);
  return public.bp_me() || jsonb_build_object('order_id', o.id);
end $$;

create or replace function public.bp_cancel_order(p_order uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare o bp.orders;
begin
  update bp.orders set status = 'cancelled', updated_at = clock_timestamp()
   where id = p_order and user_id = auth.uid() and status = 'open'
     and exists (select 1 from bp.members where user_id = auth.uid() and status = 'approved') returning * into o;
  if o.id is null then raise exception 'This order can''t be cancelled because it was already placed.'; end if;
  perform bp.tell_owner('Business Partner order ' || o.order_number || ' · cancelled', o.name || ' cancelled it');
  return public.bp_me();
end $$;

/* ---------- owner side ---------- */
create or replace function public.bp_admin() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform bp.need_owner();
  return jsonb_build_object(
    'members', coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at desc) from bp.members m), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(to_jsonb(p) order by lower(p.name), coalesce(substring(p.strength from '\d+\.?\d*')::numeric, 0), p.strength) from bp.products p), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(bp.order_json(o, true) order by o.created_at desc) from bp.orders o), '[]'::jsonb),
    'settings', (select to_jsonb(s) - 'id' from bp.settings s where id = 1));
end $$;

create or replace function public.bp_admin_member(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform bp.need_owner();
  update bp.members set name = bp.txt(p->>'name', 'Name', true), phone = bp.txt(p->>'phone', 'Phone', true, 40), -- the email is their login, so it isn't changed here
    address1 = bp.txt(p->>'address1', 'Address', true), address2 = bp.txt(p->>'address2', 'Apt or suite', false), city = bp.txt(p->>'city', 'City', true),
    state = bp.txt(p->>'state', 'State', true, 40), zip = bp.txt(p->>'zip', 'ZIP', true, 20), status = p->>'status',
    owner_note = bp.txt(p->>'owner_note', 'Note', false, 2000), updated_at = now() where user_id = (p->>'user_id')::uuid;
  if not found then raise exception 'Business Partner not found.'; end if;
end $$;

create or replace function public.bp_admin_product(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_name text; v_price numeric; v_kit int;
begin
  perform bp.need_owner();
  if coalesce((p->>'delete')::boolean, false) then delete from bp.products where id = v_id; return; end if; -- old orders keep the item's name and price
  v_name := bp.txt(p->>'name', 'Name', true); v_price := round((p->>'price')::numeric, 2); v_kit := coalesce((p->>'kit_size')::int, 10);
  if v_price is null then raise exception 'Price is required.'; end if;
  if v_id is null then
    insert into bp.products (sku, name, strength, kit_size, price, active) values (bp.txt(p->>'sku', 'Item number', false), v_name, bp.txt(p->>'strength', 'Strength', false), v_kit, v_price, coalesce((p->>'active')::boolean, true));
  else
    update bp.products set sku = bp.txt(p->>'sku', 'Item number', false), name = v_name, strength = bp.txt(p->>'strength', 'Strength', false), kit_size = v_kit, price = v_price,
      active = coalesce((p->>'active')::boolean, true), updated_at = now() where id = v_id;
    if not found then raise exception 'Item not found.'; end if;
  end if;
end $$;

-- the whole order, items included. p.seen must match, so a partner's last-second change is never overwritten unseen.
create or replace function public.bp_admin_order(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare o bp.orders; x jsonb; n int := 0; v_status text := p->>'status';
begin
  perform bp.need_owner();
  select * into o from bp.orders where id = (p->>'id')::uuid for update;
  if o.id is null then raise exception 'Order not found.'; end if;
  if (p->>'seen')::timestamptz is distinct from o.updated_at then raise exception 'This order changed since you opened it. Close it and open it again.'; end if;
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') = 0 then raise exception 'An order needs at least one item. To drop it, set the status to Cancelled.'; end if;
  update bp.orders set status = v_status, name = bp.txt(p->>'name', 'Name', true), email = bp.txt(p->>'email', 'Email', true), phone = bp.txt(p->>'phone', 'Phone', true, 40),
    address1 = bp.txt(p->>'address1', 'Address', true), address2 = bp.txt(p->>'address2', 'Apt or suite', false), city = bp.txt(p->>'city', 'City', true),
    state = bp.txt(p->>'state', 'State', true, 40), zip = bp.txt(p->>'zip', 'ZIP', true, 20),
    notes = bp.txt(p->>'notes', 'Notes', false, 2000), message = bp.txt(p->>'message', 'Message', false, 2000), owner_note = bp.txt(p->>'owner_note', 'Private note', false, 2000),
    shipping_quote = round(nullif(p->>'shipping_quote', '')::numeric, 2), shipping_home = case when p ? 'shipping_home' then coalesce(round(nullif(p->>'shipping_home', '')::numeric, 2), 0) else o.shipping_home end,
    hand_delivery = coalesce((p->>'hand_delivery')::boolean, o.hand_delivery), tracking_carrier = bp.txt(p->>'tracking_carrier', 'Carrier', false, 60), tracking_number = bp.txt(p->>'tracking_number', 'Tracking number', false, 120),
    placed_at = case when v_status in ('placed', 'shipped') then coalesce(o.placed_at, now()) when v_status = 'open' then null else o.placed_at end,
    updated_at = clock_timestamp() where id = o.id;
  delete from bp.order_items where order_id = o.id;
  for x in select value from jsonb_array_elements(p->'items') loop
    n := n + 1;
    insert into bp.order_items (id, order_id, product_id, sku, name, strength, kit_size, qty, unit_price, sort)
    values (coalesce(nullif(x->>'id', '')::uuid, gen_random_uuid()), o.id, (select id from bp.products where id = nullif(x->>'product_id', '')::uuid), bp.txt(x->>'sku', 'Item number', false),
      bp.txt(x->>'name', 'Item name', true), bp.txt(x->>'strength', 'Strength', false), coalesce((x->>'kit_size')::int, 10), (x->>'qty')::int, round((x->>'unit_price')::numeric, 2), n);
  end loop;
end $$;

create or replace function public.bp_admin_settings(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform bp.need_owner();
  update bp.settings set page_title = bp.txt(p->>'page_title', 'Page title', true), page_intro = coalesce(bp.txt(p->>'page_intro', 'Page text', false, 2000), ''),
    list_note = coalesce(bp.txt(p->>'list_note', 'List note', false, 2000), ''), email_subject = bp.txt(p->>'email_subject', 'Email subject', true),
    email_headline = bp.txt(p->>'email_headline', 'Email headline', true), email_message = bp.txt(p->>'email_message', 'Email message', true, 4000),
    ship_supplier = case when p ? 'ship_supplier' then round(nullif(p->>'ship_supplier', '')::numeric, 2) else ship_supplier end,
    ship_home = case when p ? 'ship_home' then coalesce(round(nullif(p->>'ship_home', '')::numeric, 2), 0) else ship_home end,
    auto_approve = coalesce((p->>'auto_approve')::boolean, false) where id = 1;
end $$;

/* ---------- email function only (service role) ---------- */
-- Checks the caller may send this email and hands back what goes in it. 'ordered' is claimed, so it goes out once per order.
create or replace function public.bp_mail_claim(p_kind text, p_id uuid, p_user uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare o bp.orders; v_owner boolean := exists (select 1 from public.admin_users where user_id = p_user and is_active);
begin
  if p_kind = 'ordered' then
    update bp.orders set confirm_sent_at = now() where id = p_id and user_id = p_user and confirm_sent_at is null and status = 'open' returning * into o;
  elsif p_kind = 'update' and v_owner then select * into o from bp.orders where id = p_id;
  elsif p_kind = 'approved' and v_owner then
    return (select jsonb_build_object('member', to_jsonb(m) - 'owner_note') from bp.members m where user_id = p_id and status = 'approved');
  end if;
  if o.id is null then return null; end if;
  return jsonb_build_object('order', bp.order_json(o, false), 'settings', (select to_jsonb(s) from bp.settings s where id = 1));
end $$;
create or replace function public.bp_mail_unclaim(p_id uuid) returns void language sql security definer set search_path = '' as $$
  update bp.orders set confirm_sent_at = null where id = p_id $$;

/* ---------- who may call what ---------- */
revoke all on all tables in schema bp from public, anon, authenticated;
revoke all on all functions in schema bp from public, anon, authenticated;
revoke all on function public.bp_page(), public.bp_me(), public.bp_save_me(jsonb), public.bp_save_order(uuid, jsonb, text, timestamptz, boolean), public.bp_cancel_order(uuid),
  public.bp_admin(), public.bp_admin_member(jsonb), public.bp_admin_product(jsonb), public.bp_admin_order(jsonb), public.bp_admin_settings(jsonb),
  public.bp_mail_claim(text, uuid, uuid), public.bp_mail_unclaim(uuid) from public, anon, authenticated;
grant execute on function public.bp_page() to anon, authenticated;
grant execute on function public.bp_me(), public.bp_save_me(jsonb), public.bp_save_order(uuid, jsonb, text, timestamptz, boolean), public.bp_cancel_order(uuid),
  public.bp_admin(), public.bp_admin_member(jsonb), public.bp_admin_product(jsonb), public.bp_admin_order(jsonb), public.bp_admin_settings(jsonb) to authenticated;
grant execute on function public.bp_mail_claim(text, uuid, uuid), public.bp_mail_unclaim(uuid) to service_role;
