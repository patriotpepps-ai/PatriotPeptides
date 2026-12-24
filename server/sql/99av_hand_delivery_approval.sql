-- 99av (Dec 24 2026): partner and vendor shipping rules, as the owner set them:
--   group order, shipped by Jeff:        supplier split + shipping from Jeff
--   group order, hand delivered by Jeff: supplier split only, no approval
--   from Jeff's stock:                   neither charge, but the owner approves it before they can pay
-- A stock order starts as "APPROVAL NEEDED" on its Delivery line. While it says that, no page or email shows how to pay.
-- The owner approves it free or with shipping added, from the order in the owner app.
do $m$ declare f text := pg_get_functiondef('public.ppu_partner_place_order(jsonb,text,text,boolean,text,text)'::regprocedure); a text := $a$  v_hand := coalesce(v_dlv = 'hand', false);$a$;
begin
  if position(a in f) = 0 then raise exception 'ppu_partner_place_order changed, check 99av'; end if;
  execute replace(f, a, $b$  if coalesce(p_source, 'group') = 'stock' then v_dlv := 'hand'; end if; -- 99av: no shipping on his stock, he approves it first
$b$ || a);
end $m$;

create or replace function public.ppu_hand_needs_ok() returns trigger language plpgsql set search_path = '' as $$
begin
  new.customer_notes := regexp_replace(new.customer_notes, '^(Delivery: HAND DELIVERY by Jeff)$', '\1 · APPROVAL NEEDED', 'n');
  return new;
end $$;
create trigger ppu_hand_needs_ok before insert on public.orders for each row
  when (new.storefront = 'partner_portal' and new.customer_notes ~ '(?n)^Order type: FROM JEFF''S STOCK') execute function public.ppu_hand_needs_ok();

create or replace function public.ppu_hand_decide(p_order uuid, p_approve boolean, p_shipping numeric default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_line text; v_new text; v_ship numeric := 0;
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = 'P0001'; end if;
  select * into o from public.orders where id = p_order for update;
  v_line := substring(o.customer_notes from '(?n)^(Delivery: HAND DELIVERY by Jeff.*APPROVAL NEEDED)');
  if v_line is null then raise exception 'This order isn''t waiting on your approval. Refresh and look again.' using errcode = 'P0001'; end if;
  if lower(coalesce(o.order_status, o.status, '')) in ('cancelled', 'canceled', 'rejected') then raise exception 'This order was cancelled.' using errcode = 'P0001'; end if;
  if p_approve then
    v_new := replace(v_line, 'APPROVAL NEEDED', 'approved');
  else
    v_ship := round(p_shipping, 2);
    if v_ship is null or v_ship <= 0 or v_ship > 1000 then raise exception 'Enter the shipping, from $0.01 to $1,000.' using errcode = 'P0001'; end if;
    if lower(coalesce(o.payment_status, '')) = 'paid' then raise exception 'This order is already marked paid, so shipping can''t be added.' using errcode = 'P0001'; end if;
    v_new := 'Shipping: $' || trim(to_char(v_ship, 'FM9990.00')) || ' from Jeff to you' || coalesce(' · ' || nullif(o.shipping_state, ''), '');
  end if;
  update public.orders set customer_notes = replace(o.customer_notes, v_line, v_new), shipping = coalesce(o.shipping, 0) + v_ship, total = coalesce(o.total, 0) + v_ship, updated_at = now()
   where id = o.id returning * into o;
  return jsonb_build_object('customer_notes', o.customer_notes, 'shipping', o.shipping, 'total', o.total);
end $$;
revoke all on function public.ppu_hand_needs_ok(), public.ppu_hand_decide(uuid, boolean, numeric) from public, anon;
grant execute on function public.ppu_hand_decide(uuid, boolean, numeric) to authenticated;

-- open, unpaid stock orders from before this go on hold too
update public.orders set customer_notes = regexp_replace(customer_notes, '^(Delivery: HAND DELIVERY by Jeff)$', '\1 · APPROVAL NEEDED', 'n')
 where storefront = 'partner_portal' and customer_notes ~ '(?n)^Order type: FROM JEFF''S STOCK' and customer_notes ~ '(?n)^Delivery: HAND DELIVERY by Jeff$'
   and lower(coalesce(payment_status, 'pending')) = 'pending' and lower(coalesce(order_status, status, 'pending')) = 'pending';
