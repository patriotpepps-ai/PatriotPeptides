-- Dec 24 2026 (Jeff). Applied as migration member_activity.
-- Insights: which member is signed in now, and who was signed in over the last 24 hours, by name.
-- People who only joined as Business Partners (or partners) have no customer_profiles row, so they showed as "Member". ppu_person finds their name.
create or replace function public.ppu_person(p_user uuid) returns table (name text, email text, kind text)
language sql stable security definer set search_path to '' as $$
  select coalesce(nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), ''), nullif(btrim(p.name), ''), nullif(btrim(b.name), ''),
           nullif(btrim(u.raw_user_meta_data->>'full_name'), ''), nullif(btrim(u.raw_user_meta_data->>'name'), '')),
         coalesce(nullif(c.email, ''), u.email::text, p.email, b.email),
         case when exists (select 1 from public.admin_users a where a.user_id = u.id and coalesce(a.is_active, true)) then 'Owner'
              when p.id is not null then coalesce((select t.name from public.ppu_partner_tiers t where t.id = p.tier), 'Partner')
              when b.user_id is not null and c.user_id is null then 'Business Partner' else 'Customer' end
    from auth.users u left join public.customer_profiles c on c.user_id = u.id
    left join lateral (select * from public.ppu_partners x where x.user_id = u.id and x.status = 'active' limit 1) p on true
    left join bp.members b on b.user_id = u.id
   where u.id = p_user limit 1 $$;
revoke all on function public.ppu_person(uuid) from public, anon, authenticated;

create or replace function public.ppu_member_activity(p_hours integer default 24) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = 'P0001'; end if;
  return coalesce((
    with e as (select * from public.pst_web_events where user_id is not null and at > now() - make_interval(hours => greatest(1, least(coalesce(p_hours, 24), 168)))),
    s as (select user_id, session, min(at) a, max(at) b, count(*) filter (where event = 'page_view') pages, bool_or(coalesce(app, false)) app, max(device) device,
            bool_or(event = 'order_placed') ordered, coalesce(sum(qty) filter (where event = 'add_to_bag'), 0) bag from e group by 1, 2),
    m as (select user_id, max(b) last_seen, sum(pages) pages, bool_or(ordered) ordered, sum(bag) bag,
            jsonb_agg(jsonb_build_object('from', a, 'to', b, 'pages', pages, 'app', app, 'device', device) order by a desc) visits from s group by 1)
    select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'name', w.name, 'email', w.email, 'kind', w.kind, 'last_seen', m.last_seen,
        'now', m.last_seen > now() - interval '5 minutes', 'pages', m.pages, 'ordered', m.ordered, 'bag', m.bag, 'visits', m.visits,
        'path', l.path, 'product', l.product_key) order by m.last_seen desc)
      from m left join lateral public.ppu_person(m.user_id) w on true
      left join lateral (select e.path, e.product_key from e where e.user_id = m.user_id order by e.at desc limit 1) l on true), '[]'::jsonb);
end $$;
revoke all on function public.ppu_member_activity(integer) from public, anon;
grant execute on function public.ppu_member_activity(integer) to authenticated, service_role;

do $do$
declare d text := pg_get_functiondef('public.ppu_live_visitors(integer)'::regprocedure); r record;
begin
  for r in select * from (values
    ($a$nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), ''), c.email,$a$, $a$w2.name, w2.email,$a$),
    ($a$left join public.customer_profiles c on c.user_id = coalesce(v.uid_now, d.uid_dev)$a$, $a$left join public.customer_profiles c on c.user_id = coalesce(v.uid_now, d.uid_dev)
  left join lateral public.ppu_person(coalesce(v.uid_now, d.uid_dev)) w2 on true$a$)
  ) x(old, new) loop
    if (length(d) - length(replace(d, r.old, ''))) <> length(r.old) then raise exception 'Expected this once: %', r.old; end if;
    d := replace(d, r.old, r.new);
  end loop;
  execute d;
end $do$;
