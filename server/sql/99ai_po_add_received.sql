-- Dec 22 2026 (Jeff): something came with a PO that wasn't on it. Adds the line, receives it (stock and cost go up the usual way, through
-- receive_incoming_purchase_order_lines) and returns the lot number the receive trigger made. All or nothing. Safe to re-run.
-- p = { po, product_key | product_name + strength (not on the website: no stock added), qty (vials), kit_cost (optional), vendor_batch }
create or replace function public.ppu_po_add_received(p jsonb) returns public.ppu_lots language plpgsql security definer set search_path = '' as $$
declare t public.incoming_inventory; i public.product_inventory; r public.ppu_lots; v_id text := gen_random_uuid()::text; v_qty int; v_kit numeric; v_name text; v_nm text := left(nullif(btrim(p->>'product_name'), ''), 60); v_st text := left(nullif(btrim(p->>'strength'), ''), 20); u text := coalesce(auth.jwt()->>'email', 'Admin');
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.'; end if;
  if coalesce(p->>'qty', '') !~ '^\d{1,5}$' or (p->>'qty')::int < 1 then raise exception 'Enter how many vials came in.'; end if;
  if coalesce(p->>'kit_cost', '') !~ '^(\d{1,6}(\.\d{1,2})?)?$' then raise exception 'Enter the kit cost as a number.'; end if;
  v_qty := (p->>'qty')::int; v_kit := coalesce(nullif(p->>'kit_cost', '')::numeric, 0);
  select * into t from public.incoming_inventory where lower(po_number) = lower(btrim(p->>'po')) order by (status = 'cancelled'), created_at limit 1;
  if t.id is null then raise exception 'That PO wasn''t found.'; end if;
  if nullif(p->>'product_key', '') is not null then
    select * into i from public.product_inventory where product_key = p->>'product_key';
    if i.id is null then raise exception 'That product wasn''t found.'; end if;
    v_name := concat_ws(' — ', i.display_name, nullif(i.strength, ''));
  else
    if v_nm is null then raise exception 'Type the product name.'; end if;
    v_name := concat_ws(' — ', v_nm, v_st);
  end if;
  insert into public.incoming_inventory (id, product_id, product_key, product_name, ordered_quantity, kit_cost, kit_vial_count, cost_per_unit, shipping_cost, total_cost, supplier_name, vendor_id, vendor_name, lead_time_days,
    status, notes, ordered_at, expected_arrival_date, created_by, created_by_email, audit_note, created_at, updated_at, po_number)
  values (v_id, i.id::text, i.product_key, v_name, v_qty, v_kit, 10, round(v_kit / 10, 4), 0, round(v_kit * v_qty / 10, 2), t.supplier_name, t.vendor_id, t.vendor_name, t.lead_time_days,
    'ordered', 'Came with the order, added at receiving', t.ordered_at, t.expected_arrival_date, auth.uid()::text, nullif(auth.jwt()->>'email', ''),
    'Not on the original order. Added to ' || t.po_number || ' at receiving by ' || u || '.', now(), now(), t.po_number);
  perform public.receive_incoming_purchase_order_lines(t.po_number, array[v_id]);
  select * into r from public.ppu_lots where incoming_id = v_id;
  if r.id is null then raise exception 'The lot number couldn''t be made, so nothing was added. Try again.'; end if;
  update public.ppu_lots set vendor_batch = left(nullif(btrim(p->>'vendor_batch'), ''), 60),
    product_name = case when i.id is null then v_nm else product_name end, strength = case when i.id is null then v_st else strength end,
    code = case when i.id is null then public.ppu_lot_code(null, v_nm, v_st) else code end where id = r.id returning * into r;
  return r;
end $$;
revoke all on function public.ppu_po_add_received(jsonb) from public, anon, authenticated;
grant execute on function public.ppu_po_add_received(jsonb) to authenticated;
