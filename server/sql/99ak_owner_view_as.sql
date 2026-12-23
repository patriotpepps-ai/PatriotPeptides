-- Dec 23 2026 (Jeff): "just click in as a business partner and as a vendor partner or promoter just to see what they see."
-- Owner only and read only (STABLE: Postgres itself refuses any write). Returns what a brand-new, approved member of that kind gets.
-- Nobody's own orders, details or codes are in it. Used by js/ppu-viewas.js (business-partners.html?see=business, vendor.html?see=vendor|partner|promoter).
create or replace function public.ppu_view_as(p_kind text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_tier int := case p_kind when 'promoter' then 1 when 'partner' then 2 when 'vendor' then 3 end; v_t public.ppu_partner_tiers;
begin
  if auth.uid() is null or not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = '42501'; end if;
  if p_kind = 'business' then
    return jsonb_build_object(
      'list_note', (select list_note from bp.settings where id = 1),
      'pay', (select jsonb_build_object('pay_venmo', s.pay_venmo, 'pay_cashapp', s.pay_cashapp, 'pay_crypto', s.pay_crypto, 'pay_crypto_coin', s.pay_crypto_coin) from bp.settings s where s.id = 1),
      'products', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'sku', p.sku, 'name', p.name, 'strength', p.strength, 'kit_size', p.kit_size, 'price', p.price)
        order by lower(p.name), coalesce(substring(p.strength from '\d+\.?\d*')::numeric, 0), p.strength) from bp.products p where p.active), '[]'::jsonb),
      'tests', bp.tests_json('00000000-0000-0000-0000-000000000000'::uuid));
  end if;
  if v_tier is null then raise exception 'Unknown view.'; end if;
  select * into v_t from public.ppu_partner_tiers where id = v_tier;
  return jsonb_build_object('tier', v_tier, 'tier_name', v_t.name, 'has_prices', v_t.has_prices,
    'tests', case when v_t.has_prices then coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'compound', t.compound, 'strength', t.strength, 'lab', t.lab, 'tests', t.tests,
        'note', t.note, 'cost_each', t.cost_each, 'test_week', t.test_week, 'join_by', t.join_by, 'status', t.status, 'open', o.open, 'people', n.n,
        'spots_left', case when t.max_spots is null then null else greatest(t.max_spots - n.n, 0) end, 'joined', false) order by o.open desc, t.test_week, t.created_at)
      from public.ppu_tests t
      cross join lateral (select t.status = 'open' and (t.join_by is null or now() < t.join_by) as open) o
      cross join lateral (select bp.test_people(t.id) as n) n
      where t.status = 'open' and t.created_at > now() - interval '120 days'), '[]'::jsonb) else '[]'::jsonb end,
    'groups', case when v_t.has_prices then coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'order_date', g.order_date, 'cutoff_at', g.cutoff_at, 'note', g.note,
        'status', g.status, 'open', now() < g.cutoff_at, 'ship_mode', 'group', 'tracking_number', g.tracking_number, 'tracking_carrier', g.tracking_carrier, 'tracking_note', g.tracking_note,
        'po_shipments', '[]'::jsonb, 'lines', '[]'::jsonb) order by g.order_date)
      from public.ppu_group_orders g where g.status = 'open' and now() < g.cutoff_at + interval '7 days'), '[]'::jsonb) else '[]'::jsonb end);
end $$;
revoke all on function public.ppu_view_as(text) from public, anon;
grant execute on function public.ppu_view_as(text) to authenticated;
