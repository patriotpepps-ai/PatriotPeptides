-- Dec 24 2026 (Jeff): someone who opened a page signed out and then signed in on it (Business Partners, group testing) never showed in
-- Insights, because only the signed-out page load was counted. Pages now check in after sign-in and every 2 minutes while open
-- (pst-core.js), and Insights also counts sign-ins that nothing else recorded.
create table if not exists public.ppu_member_seen (
  session text not null, user_id uuid not null references auth.users(id) on delete cascade,
  first_at timestamptz not null default now(), last_at timestamptz not null default now(), path text, device text, app boolean not null default false,
  primary key (session, user_id)
);
create index if not exists ppu_member_seen_last on public.ppu_member_seen(last_at);
create index if not exists ppu_member_seen_user on public.ppu_member_seen(user_id);
alter table public.ppu_member_seen enable row level security;
revoke all on public.ppu_member_seen from public, anon, authenticated;
grant all on public.ppu_member_seen to service_role;

create or replace function public.ppu_seen(p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare v_s text := left(coalesce(p->>'session', ''), 40);
begin
  if auth.uid() is null or length(v_s) < 8 then return; end if;
  delete from public.ppu_member_seen where user_id = auth.uid() and last_at < now() - interval '14 days';
  if (select count(*) from public.ppu_member_seen where user_id = auth.uid() and session <> v_s and first_at > now() - interval '1 day') >= 100 then return; end if;
  insert into public.ppu_member_seen(session, user_id, path, device, app)
  values (v_s, auth.uid(), left(p->>'path', 200), case when p->>'device' in ('mobile', 'tablet', 'desktop') then p->>'device' end, coalesce((p->>'app')::boolean, false))
  on conflict (session, user_id) do update set last_at = now(), path = excluded.path;
exception when others then null;
end $$;
revoke all on function public.ppu_seen(jsonb) from public, anon;
grant execute on function public.ppu_seen(jsonb) to authenticated, service_role;

create or replace function public.ppu_member_activity(p_hours integer default 24) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_from timestamptz := now() - make_interval(hours => greatest(1, least(coalesce(p_hours, 24), 168)));
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = 'P0001'; end if;
  return coalesce((
    with w0 as (select e.session, coalesce(e.user_id, k.user_id) user_id, e.at, e.event, e.path, e.product_key, e.qty, e.app, e.device
        from public.pst_web_events e left join lateral (select m.user_id from public.ppu_member_seen m where e.user_id is null and m.session = e.session and m.first_at >= e.at order by m.first_at limit 1) k on true
        where e.at > v_from and coalesce(e.user_id, k.user_id) is not null),
    e as (select * from w0
      union all select m.session, m.user_id, z.at, 'seen', m.path, null, null, m.app, m.device from public.ppu_member_seen m cross join lateral (values (greatest(m.first_at, v_from)), (m.last_at)) z(at) where m.last_at > v_from
      -- a sign-in nothing else recorded
      union all select 'login:' || s.id, s.user_id, s.created_at, 'seen', null, null, null, false, case when s.user_agent ~* 'mobile|iphone|android' then 'mobile' when s.user_agent is not null then 'desktop' end
        from auth.sessions s where s.created_at > v_from
          and not exists (select 1 from public.admin_users a where a.user_id = s.user_id)
          and not exists (select 1 from w0 where w0.user_id = s.user_id and w0.at between s.created_at - interval '2 minutes' and s.created_at + interval '30 minutes')
          and not exists (select 1 from public.ppu_member_seen m where m.user_id = s.user_id and m.first_at <= s.created_at + interval '30 minutes' and m.last_at >= s.created_at - interval '2 minutes')),
    s as (select user_id, session, min(at) a, max(at) b, count(*) filter (where event = 'page_view') pages, bool_or(coalesce(app, false)) app, max(device) device,
            bool_or(event = 'order_placed') ordered, coalesce(sum(qty) filter (where event = 'add_to_bag'), 0) bag from e group by 1, 2),
    m as (select user_id, max(b) last_seen, sum(greatest(1, pages)) pages, bool_or(ordered) ordered, sum(bag) bag,
            jsonb_agg(jsonb_build_object('from', a, 'to', b, 'pages', greatest(1, pages), 'app', app, 'device', device) order by a desc) visits from s group by 1)
    select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'name', w.name, 'email', w.email, 'kind', w.kind, 'last_seen', m.last_seen,
        'now', m.last_seen > now() - interval '5 minutes', 'pages', m.pages, 'ordered', m.ordered, 'bag', m.bag, 'visits', m.visits,
        'path', l.path, 'product', l.product_key) order by m.last_seen desc)
      from m left join lateral public.ppu_person(m.user_id) w on true
      left join lateral (select e.path, e.product_key from e where e.user_id = m.user_id order by e.at desc, (e.event = 'seen') limit 1) l on true), '[]'::jsonb);
end $$;
