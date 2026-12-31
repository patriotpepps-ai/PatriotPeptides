-- Dec 31 2026 (Jeff): Insights shows what is in visitors' bags right now, signed in or not.
-- The store sends the bag's contents whenever it changes (pst-core.js). One row per browser; an empty bag removes the row.
create table if not exists public.ppu_bags (
  visitor text primary key check (length(visitor) between 8 and 40),
  user_id uuid references auth.users(id) on delete cascade,
  items jsonb not null, device text, app boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists ppu_bags_updated on public.ppu_bags(updated_at);
create index if not exists ppu_bags_user on public.ppu_bags(user_id);
alter table public.ppu_bags enable row level security;
revoke all on public.ppu_bags from public, anon, authenticated;
grant all on public.ppu_bags to service_role;

create or replace function public.ppu_bag_save(p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare v_v text := left(coalesce(p->>'visitor', ''), 40); v_items jsonb;
begin
  if length(v_v) < 8 or jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') > 200 then return; end if;
  -- only real products are kept
  select jsonb_agg(jsonb_build_object('key', x.k, 'qty', x.q) order by x.n) into v_items from (
    select i.v->>'key' k, (i.v->>'qty')::int q, i.n from jsonb_array_elements(p->'items') with ordinality i(v, n)
     where (i.v->>'qty') ~ '^[1-9]\d{0,3}$' and exists (select 1 from public.product_inventory pi where pi.product_key = i.v->>'key')) x;
  if v_items is null then delete from public.ppu_bags where visitor = v_v; return; end if;
  if not exists (select 1 from public.ppu_bags where visitor = v_v) then
    delete from public.ppu_bags where updated_at < now() - interval '60 days';
    if (select count(*) from public.ppu_bags where created_at > now() - interval '1 hour') >= 500 then return; end if; -- flood guard
  end if;
  insert into public.ppu_bags as b (visitor, user_id, items, device, app)
  values (v_v, auth.uid(), v_items, case when p->>'device' in ('mobile', 'tablet', 'desktop') then p->>'device' end, coalesce((p->>'app')::boolean, false))
  on conflict (visitor) do update set user_id = coalesce(excluded.user_id, b.user_id), items = excluded.items, device = excluded.device, app = excluded.app,
    updated_at = case when b.items is distinct from excluded.items then now() else b.updated_at end;
exception when others then null;
end $$;
revoke all on function public.ppu_bag_save(jsonb) from public;
grant execute on function public.ppu_bag_save(jsonb) to anon, authenticated, service_role;

create or replace function public.ppu_visitor_bags(p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = 'P0001'; end if;
  return coalesce((
    with b as (select b.*, coalesce(b.user_id, d.uid) uid, b.user_id is null and d.uid is not null as probably from public.ppu_bags b
        left join lateral (select (array_agg(distinct e.user_id))[1] uid from public.pst_web_events e where e.visitor = b.visitor and e.user_id is not null having count(distinct e.user_id) = 1) d on true),
    r as (select b.*, greatest(s.last_seen, b.updated_at) seen, s.visits, s.came_from, s.checkout, s.looked, s.searched from b
        left join lateral (select max(e.at) last_seen, count(distinct e.session) visits,
            (array_agg(coalesce(nullif(e.utm_source, ''), nullif(e.ref_host, '')) order by e.at) filter (where coalesce(nullif(e.utm_source, ''), nullif(e.ref_host, '')) is not null))[1] came_from,
            bool_or(e.event = 'checkout_start' and e.at >= b.created_at) checkout,
            array_agg(distinct e.product_key) filter (where e.event = 'product_view' and e.product_key is not null) looked,
            array_agg(distinct e.term) filter (where e.event = 'search' and e.term is not null) searched
          from public.pst_web_events e where e.visitor = b.visitor and e.at > now() - interval '30 days') s on true)
    select jsonb_agg(to_jsonb(x) order by x.last_seen desc) from (
      select r.uid user_id, w.name, w.email, w.kind, r.probably, r.items, r.device, r.app, r.updated_at, r.seen last_seen,
          r.seen > now() - interval '5 minutes' as now, greatest(1, coalesce(r.visits, 1)) visits, r.came_from, coalesce(r.checkout, false) checkout, r.looked, r.searched
        from r left join lateral public.ppu_person(r.uid) w on true
       where w.kind is distinct from 'Owner' and r.seen > now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 60)))
       order by r.seen desc limit 200) x), '[]'::jsonb);
end $$;
revoke all on function public.ppu_visitor_bags(integer) from public, anon;
grant execute on function public.ppu_visitor_bags(integer) to authenticated, service_role;
