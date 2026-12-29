-- 99au (Dec 24 2026): the owner gets an email for EVERY order, whichever page or app it came from.
-- Orders checked out on the site are already emailed to the owner by send-order-email (they hold an 'order' claim).
-- Once a minute this finds any other new order (partner apps, automatic refills, group orders, Business Partners) and has
-- ppu-owner-order-mail send it. One email per order. Orders the owner typed in himself are left out.
alter table public.ppu_email_claims drop constraint ppu_email_claims_kind_check;
alter table public.ppu_email_claims add constraint ppu_email_claims_kind_check check (kind in ('order', 'welcome', 'owner'));

create or replace function public.ppu_owner_mail_due() returns table (id uuid, biz boolean, created_at timestamptz) language sql stable security definer set search_path = '' as $$
  select o.id, false, o.created_at from public.orders o
   where o.created_at > now() - interval '1 day' and o.created_at < now() - interval '3 minutes' -- time for the checkout to finish and send its own
     and not o.is_custom and coalesce(o.admin_notes, '') not like 'Created manually by admin.%'
     and not exists (select 1 from public.ppu_email_claims c where c.ref = o.id and c.kind in ('order', 'owner'))
  union all
  select b.id, true, b.created_at from bp.orders b
   where b.created_at > now() - interval '1 day' and b.created_at < now() - interval '1 minute'
     and not exists (select 1 from public.ppu_email_claims c where c.ref = b.id and c.kind = 'owner')
  order by 3 $$;

-- takes the next order to send (null when there are none); ppu_email_release('owner', id) puts it back if the email fails
create or replace function public.ppu_owner_mail_claim() returns jsonb language plpgsql security definer set search_path = '' as $$
declare d record; o public.orders; b bp.orders;
begin
  for d in select * from public.ppu_owner_mail_due() loop
    insert into public.ppu_email_claims (kind, ref) values ('owner', d.id) on conflict do nothing;
    if not found then continue; end if;
    if d.biz then
      select * into b from bp.orders x where x.id = d.id;
      return jsonb_build_object('id', b.id, 'biz', true, 'number', b.order_number, 'name', b.name, 'email', b.email, 'phone', b.phone, 'notes', b.notes, 'shipping', b.shipping_quote,
        'address', concat_ws(', ', nullif(b.address1, ''), nullif(b.address2, ''), b.city, concat_ws(' ', b.state, b.zip)),
        'total', (select coalesce(sum(i.qty * i.unit_price), 0) from bp.order_items i where i.order_id = b.id) + coalesce(b.shipping_quote, 0),
        'items', (select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'strength', i.strength, 'qty', i.qty, 'total', i.qty * i.unit_price) order by i.sort, i.name), '[]') from bp.order_items i where i.order_id = b.id));
    end if;
    select * into o from public.orders x where x.id = d.id;
    return jsonb_build_object('id', o.id, 'biz', false, 'number', coalesce(o.order_number, o.id::text), 'name', o.shipping_name, 'email', o.customer_email, 'phone', o.shipping_phone,
      'notes', concat_ws(E'\n', nullif(o.customer_notes, ''), nullif(o.admin_notes, '')), 'shipping', coalesce(o.shipping, 0), 'discount', coalesce(o.discount_amount, 0), 'total', coalesce(o.total, 0),
      'payment', o.payment_method, 'payment_status', o.payment_status,
      'address', concat_ws(', ', nullif(o.shipping_address_line1, ''), nullif(o.shipping_address_line2, ''), nullif(o.shipping_city, ''), nullif(concat_ws(' ', o.shipping_state, o.shipping_zip), '')),
      'items', (select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(c.display_name, r.name, i.product_name, 'Item'), 'strength', coalesce(nullif(btrim(c.strength), ''), i.product_strength), 'qty', i.quantity, 'total', i.line_total) order by i.created_at, i.product_name), '[]')
        from public.order_items i
        left join lateral (select p.display_name, p.strength from public.product_catalog p where p.product_key = i.product_key limit 1) c on true
        left join lateral (select r.name from public.ppu_partner_prices r where 'PTR-' || r.sku = i.product_key order by (r.name = i.product_name) desc limit 1) r on true
        where i.order_id = o.id));
  end loop;
  return null;
end $$;

revoke all on function public.ppu_owner_mail_due(), public.ppu_owner_mail_claim() from public, anon, authenticated;
grant execute on function public.ppu_owner_mail_claim() to service_role;

-- orders from before this went live don't get a late email
insert into public.ppu_email_claims (kind, ref) select 'owner', x.id from public.orders x union all select 'owner', y.id from bp.orders y on conflict do nothing;

select cron.schedule('ppu-owner-order-mail', '* * * * *', $c$
  select net.http_post(url := 'https://aoovvhbjugmqevwvekku.supabase.co/functions/v1/ppu-owner-order-mail', body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-key', (select value from public.pst_app_secrets where key = 'hook_key')), timeout_milliseconds := 20000)
  where exists (select 1 from public.ppu_owner_mail_due()); $c$);
