-- Dec 24 2026 (Jeff). Applied as migration partner_delivery_and_stock.
-- Partner program (vendor.html), direct orders and group orders:
--   * ship_fee ($25, supplier split) is automatic on every group order.
--   * home_fee ($15, Jeff to them) is added ONLY when they pick "Jeff ships it to me". Not picked (PepHouse and coop orders) or hand delivered = no charge.
--   * a direct order says what it is: part of the group order, or from Jeff's stock (no supplier split).
-- ppu_group_members.hand_deliver: true = hand delivery, false = they picked shipping from Jeff, null = not picked yet.
alter table public.ppu_group_members alter column hand_deliver drop default, alter column hand_deliver drop not null;
update public.ppu_group_members m set hand_deliver = null
  from public.ppu_group_orders g where g.id = m.group_id and g.status = 'open' and m.order_id is null and m.hand_deliver is false;

do $do$
declare d text; r record; f oid := 'public.ppu_partner_place_order(jsonb,text,text,boolean)'::regprocedure;
begin
  -- group orders
  for r in select * from (values
    ('public.ppu_group_submit(uuid)', 'v_home := case when m.hand_deliver then 0 else public.ppu_partner_home_fee() end;', 'v_home := case when m.hand_deliver is false then public.ppu_partner_home_fee() else 0 end;'),
    ('public.ppu_group_submit(uuid)', $a$|| ' + $' || trim(to_char(v_home, 'FM990.00')) || ' to you' ||$a$, $a$|| case when m.hand_deliver is false then ' + $' || trim(to_char(v_home, 'FM990.00')) || ' to you' else ' · delivery from Jeff not picked' end ||$a$),
    ('public.ppu_group_save(uuid,jsonb,text,text,boolean,text)', $a$then false else coalesce(p_hand_deliver, false) end$a$, $a$then false else p_hand_deliver end$a$)
  ) v(fn, old, new) loop
    d := pg_get_functiondef(r.fn::regprocedure);
    if (length(d) - length(replace(d, r.old, ''))) <> length(r.old) then raise exception 'Expected this once in %: %', r.fn, r.old; end if;
    execute replace(d, r.old, r.new);
  end loop;

  -- direct orders: two more optional choices at the end, so callers that don't send them keep working
  d := pg_get_functiondef(f);
  for r in select * from (values
    ('p_hand_deliver boolean DEFAULT false)', 'p_hand_deliver boolean DEFAULT false, p_source text DEFAULT ''group''::text, p_delivery text DEFAULT NULL::text)'),
    ('v_hand boolean := coalesce(p_hand_deliver, false);', $a$v_dlv text := coalesce(p_delivery, case when p_hand_deliver then 'hand' end); v_hand boolean; v_stock boolean := coalesce(p_source, 'group') = 'stock';$a$),
    ($a$  if v_uid is null then raise exception 'Please sign in.'$a$, $a$  v_hand := coalesce(v_dlv = 'hand', false);
  if coalesce(p_source, 'group') not in ('group', 'stock') then raise exception 'Choose group order or Jeff''s stock.' using errcode = 'P0001'; end if;
  if v_dlv is not null and v_dlv not in ('hand', 'ship') then raise exception 'Choose hand delivery or shipping from Jeff.' using errcode = 'P0001'; end if;
  if v_uid is null then raise exception 'Please sign in.'$a$),
    ('v_split := public.ppu_partner_ship_fee(); v_home := case when v_hand then 0 else public.ppu_partner_home_fee() end;', $a$v_split := case when v_stock then 0 else public.ppu_partner_ship_fee() end; v_home := case when v_dlv = 'ship' then public.ppu_partner_home_fee() else 0 end;$a$),
    ($a$      case when v_hand then 'Delivery: HAND DELIVERY by Jeff · supplier split $' || trim(to_char(v_split, 'FM990.00')) else 'Shipping: supplier split $' || trim(to_char(v_split, 'FM990.00')) || ' + $' || trim(to_char(v_home, 'FM990.00')) || ' to you' || coalesce(' · ' || v_st, '') end,$a$,
     $a$      case when v_stock then 'Order type: FROM JEFF''S STOCK, not part of a group order' else 'Order type: Part of the group order' end,
      case when v_stock and v_hand then 'Delivery: HAND DELIVERY by Jeff'
           when v_stock then 'Shipping: ' || case when v_dlv = 'ship' then '$' || trim(to_char(v_home, 'FM990.00')) || ' from Jeff to you' else 'delivery from Jeff not picked' end || coalesce(' · ' || v_st, '')
           when v_hand then 'Delivery: HAND DELIVERY by Jeff · supplier split $' || trim(to_char(v_split, 'FM990.00'))
           else 'Shipping: supplier split $' || trim(to_char(v_split, 'FM990.00')) || case when v_dlv = 'ship' then ' + $' || trim(to_char(v_home, 'FM990.00')) || ' to you' else ' · delivery from Jeff not picked' end || coalesce(' · ' || v_st, '') end,$a$),
    ($a$'hand_deliver', v_hand,$a$, $a$'hand_deliver', v_hand, 'source', case when v_stock then 'stock' else 'group' end, 'delivery', v_dlv,$a$)
  ) v(old, new) loop
    if (length(d) - length(replace(d, r.old, ''))) <> length(r.old) then raise exception 'Expected this once in place_order: %', r.old; end if;
    d := replace(d, r.old, r.new);
  end loop;
  drop function public.ppu_partner_place_order(jsonb, text, text, boolean);
  execute d;
end $do$;
revoke all on function public.ppu_partner_place_order(jsonb, text, text, boolean, text, text) from public, anon;
grant execute on function public.ppu_partner_place_order(jsonb, text, text, boolean, text, text) to authenticated, service_role;
