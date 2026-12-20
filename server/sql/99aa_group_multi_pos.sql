-- 99aa (Dec 20 2026): a group order can have more than one linked PO.
-- Each linked PO stays its own order with its own tracking. Existing single-PO rows keep working.
-- Run this whole file in the Supabase SQL editor (idempotent).

-- Allow several group buy POs on the same group order (was unique on group_id).
drop index if exists public.ppu_group_pos_group;
create index if not exists ppu_group_pos_group on public.ppu_group_pos (group_id) where group_id is not null;

-- Store POs (incoming_inventory, keyed by po_number) can also ride with a group order.
create table if not exists public.ppu_group_store_pos (
  group_id  uuid not null references public.ppu_group_orders(id) on delete cascade,
  po_number text not null,
  linked_by uuid,
  linked_at timestamptz not null default now(),
  primary key (group_id, po_number)
);
create unique index if not exists ppu_group_store_pos_one on public.ppu_group_store_pos (po_number);
alter table public.ppu_group_store_pos enable row level security;
drop policy if exists "owners manage linked store pos" on public.ppu_group_store_pos;
create policy "owners manage linked store pos" on public.ppu_group_store_pos for all to authenticated using (public.ppu_is_owner()) with check (public.ppu_is_owner());

-- Partners see each linked PO's tracking separately (never mashed into one shipment).
create or replace function public.ppu_group_mine() returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare me public.ppu_partners;
begin
  me := public.ppu_group_me();
  if me.id is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(g order by g->>'order_date') from (
    select jsonb_build_object('id', o.id, 'title', o.title, 'order_date', o.order_date, 'cutoff_at', o.cutoff_at, 'note', o.note,
      'status', o.status, 'open', o.status = 'open' and now() < o.cutoff_at,
      'saved_at', m.saved_at, 'payment_method', m.payment_method, 'notes', m.notes, 'order_id', m.order_id,
      'order_number', x.order_number, 'order_total', x.total,
      'tracking_number', o.tracking_number, 'tracking_carrier', o.tracking_carrier, 'tracking_note', o.tracking_note, 'tracking_updated_at', o.tracking_updated_at,
      'my_tracking_number', x.tracking_number, 'my_tracking_carrier', x.tracking_carrier,
      'po_shipments', coalesce((
        select jsonb_agg(s.j order by s.ord, s.po_number)
        from (
          select p.po_number, 0 as ord, jsonb_build_object('po_number', p.po_number, 'tracking', p.tracking, 'carrier', p.carrier, 'kind', 'group') as j
          from public.ppu_group_pos p where p.group_id = o.id
          union all
          select sp.po_number, 1 as ord, jsonb_build_object(
            'po_number', sp.po_number,
            'tracking', (select i.tracking_number from public.incoming_inventory i where i.po_number = sp.po_number and coalesce(i.tracking_number, '') <> '' order by i.updated_at desc nulls last limit 1),
            'carrier', null,
            'kind', 'store') as j
          from public.ppu_group_store_pos sp where sp.group_id = o.id
        ) s
      ), '[]'::jsonb),
      'lines', coalesce((select jsonb_agg(jsonb_build_object('price_id', l.price_id, 'qty', l.qty, 'name', pr.name, 'amount', pr.amount, 'pack', pr.pack, 'price', pr.price) order by pr.sort, pr.name)
        from public.ppu_group_lines l join public.ppu_partner_prices pr on pr.id = l.price_id and pr.tier = me.tier
        where l.group_id = o.id and l.partner_id = me.id), '[]'::jsonb)) g
    from public.ppu_group_orders o left join public.ppu_group_members m on m.group_id = o.id and m.partner_id = me.id
      left join public.orders x on x.id = m.order_id
    where (o.status = 'open' and now() < o.cutoff_at + interval '7 days')
       or (o.status = 'submitted' and m.order_id is not null and o.submitted_at > now() - interval '45 days')
  ) s), '[]'::jsonb);
end $function$;
