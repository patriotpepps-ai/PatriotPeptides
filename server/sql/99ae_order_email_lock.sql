-- Order email lock (Dec 22 2026). send-order-email used to send whatever anyone posted to it, to any address.
-- Now only the owner (or a database hook) can do that. Everyone else gets two emails, each once, filled in from the
-- database instead of from the browser: their own order confirmation, and the welcome email for a brand-new account.
-- Both go to the login email only. Adds new objects; changes nothing that existed. Safe to re-run.

create table if not exists public.ppu_email_claims (
  kind text not null check (kind in ('order', 'welcome')), ref uuid not null, claimed_at timestamptz not null default now(),
  primary key (kind, ref)
);
alter table public.ppu_email_claims enable row level security;
revoke all on public.ppu_email_claims from public, anon, authenticated;
grant select, insert, delete on public.ppu_email_claims to service_role;

-- text a customer typed: short, one line, and nothing that looks like a link or an email address
create or replace function public.ppu_email_plain(v text, p_max integer) returns text language sql immutable set search_path = '' as $$
  select case when t ~* '(://|@|www\.|\.(com|net|org|io|co|ru|xyz|info|me|app|shop|site|online|link)\M)' then null else nullif(left(t, p_max), '') end
    from (select btrim(regexp_replace(coalesce(v, ''), '\s+', ' ', 'g')) t) x $$;

-- hands back the email's contents once, or null when there's nothing this caller may send
create or replace function public.ppu_email_gate(p_kind text, p_user uuid, p_ref text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.orders; u record; v_name text;
begin
  if p_kind = 'welcome' then
    select id, email, raw_user_meta_data m into u from auth.users where email = lower(btrim(p_ref)) and created_at > now() - interval '1 hour' limit 1;
    if u.id is null then return null; end if;
    insert into public.ppu_email_claims (kind, ref) values ('welcome', u.id) on conflict do nothing;
    if not found then return null; end if;
    return jsonb_build_object('claim', u.id, 'payload', jsonb_build_object('type', 'account_created', 'to', u.email,
      'customer_name', public.ppu_email_plain(concat_ws(' ', u.m->>'first_name', u.m->>'last_name'), 80)));
  elsif p_kind = 'order' then
    select * into o from public.orders x where (x.order_number = p_ref or x.id::text = p_ref) and coalesce(x.customer_id, x.user_id) = p_user
       and x.created_at > now() - interval '1 hour' limit 1;
    if o.id is null then return null; end if;
    select id, email into u from auth.users where id = p_user;
    if u.email is null then return null; end if;
    insert into public.ppu_email_claims (kind, ref) values ('order', o.id) on conflict do nothing;
    if not found then return null; end if;
    select public.ppu_email_plain(concat_ws(' ', p.first_name, p.last_name), 80) into v_name from public.customer_profiles p where p.user_id = p_user limit 1;
    return jsonb_build_object('claim', o.id, 'payload', jsonb_build_object('type', 'order_received', 'to', u.email, 'user_id', p_user,
      'customerName', coalesce(v_name, public.ppu_email_plain(o.shipping_name, 80)), 'orderNumber', coalesce(o.order_number, o.id::text),
      'subtotal', coalesce(o.subtotal, 0), 'discount', coalesce(o.discount_amount, 0), 'shipping', coalesce(o.shipping, 0), 'tax', coalesce(o.tax, 0), 'total', coalesce(o.total, 0),
      'paymentMethod', o.payment_method, 'paymentStatus', 'pending',
      -- names come from the catalog or a partner price sheet, never from what the browser saved; free extras are left off, as before
      'items', coalesce((select jsonb_agg(jsonb_build_object('name', concat_ws(' · ', n.name, n.strength), 'strength', coalesce(n.strength, ''), 'quantity', i.quantity, 'price', i.unit_price, 'total', i.line_total) order by i.created_at, n.name, n.strength)
        from public.order_items i
        left join lateral (select c.display_name, c.strength from public.product_catalog c where c.product_key = i.product_key limit 1) c on true
        left join lateral (select r.name from public.ppu_partner_prices r where 'PTR-' || r.sku = i.product_key order by (r.name = i.product_name) desc limit 1) r on true
        cross join lateral (select coalesce(c.display_name, r.name, 'Item') name, case when c.display_name is not null then nullif(btrim(c.strength), '') else public.ppu_email_plain(i.product_strength, 40) end strength) n
        where i.order_id = o.id and i.unit_price > 0), '[]'::jsonb)));
  end if;
  return null;
end $$;

-- the email didn't go out: let it be tried again
create or replace function public.ppu_email_release(p_kind text, p_claim uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.ppu_email_claims where kind = p_kind and ref = p_claim $$;

revoke all on function public.ppu_email_plain(text, integer), public.ppu_email_gate(text, uuid, text), public.ppu_email_release(text, uuid) from public, anon, authenticated;
grant execute on function public.ppu_email_gate(text, uuid, text), public.ppu_email_release(text, uuid) to service_role;
