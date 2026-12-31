-- Dec 31 2026: Insights shows who to follow up with. Read-only, owners only.
-- ppu_insights_people: left in the bag, looking but not buying, best customers, gone quiet.
-- ppu_member_timeline: one member's visits, bag adds, searches and orders.
-- A visit made before signing in counts for a member only when that device has been used by that one member.
create or replace function public.ppu_insights_people(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_from timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 90)));
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = 'P0001'; end if;
  return (
    with dev as materialized (select visitor, (array_agg(distinct user_id))[1] user_id from public.pst_web_events where user_id is not null group by 1 having count(distinct user_id) = 1),
    ev as materialized (select coalesce(e.user_id, dev.user_id) user_id, e.at, e.event, e.session, e.product_key, greatest(1, coalesce(e.qty, 1)) qty
        from public.pst_web_events e left join dev on dev.visitor = e.visitor
        where e.at > v_from and e.event in ('product_view', 'add_to_bag') and e.product_key is not null and coalesce(e.user_id, dev.user_id) is not null),
    ord as materialized (select o.id, o.customer_id user_id, o.created_at, coalesce(o.total, 0) total, lower(coalesce(o.payment_status, '')) ps from public.orders o
        where o.customer_id is not null and lower(coalesce(o.order_status, o.status, '')) not in ('cancelled', 'canceled', 'rejected', 'refunded')),
    who as materialized (select u.user_id, w.name, w.email, w.kind from (select user_id from ev union select user_id from ord) u
        cross join lateral public.ppu_person(u.user_id) w where w.kind is distinct from 'Owner'),
    prod as materialized (select i.product_key, max(i.display_name) dn, max(i.strength) st
        from public.product_inventory i group by 1),
    bag as (select e.user_id, e.product_key, sum(e.qty) qty, max(e.at) at from ev e
        where e.event = 'add_to_bag' and not exists (select 1 from ord o where o.user_id = e.user_id and o.created_at >= e.at) group by 1, 2),
    bag_m as (select b.user_id, max(b.at) at,
          jsonb_agg(jsonb_build_object('key', b.product_key, 'name', nullif(concat_ws(' ', p.dn, p.st), ''), 'qty', b.qty, 'at', b.at) order by b.at desc) items
        from bag b left join prod p on p.product_key = b.product_key group by 1),
    looked as (select e.user_id, coalesce(p.dn, e.product_key) dn, count(*) views, count(distinct e.session) visits, min(e.at) first_at, max(e.at) at
        from ev e left join prod p on p.product_key = e.product_key where e.event = 'product_view' group by 1, 2 having count(distinct e.session) >= 2 or count(*) >= 3),
    look_m as (select l.user_id, max(l.at) at, max(l.visits) mv, sum(l.views) tv,
          jsonb_agg(jsonb_build_object('name', l.dn, 'views', l.views, 'visits', l.visits, 'at', l.at) order by l.visits desc, l.views desc) items
        from looked l where not exists (select 1 from ord o join public.order_items i on i.order_id = o.id left join prod p on p.product_key = i.product_key
            where o.user_id = l.user_id and o.created_at >= l.first_at and coalesce(p.dn, i.product_key, i.product_name) = l.dn)
        group by 1),
    cust as (select o.user_id, count(*) orders, sum(o.total) spent, max(o.created_at) last_at,
          case when count(*) > 1 then extract(epoch from max(o.created_at) - min(o.created_at)) / 86400 / (count(*) - 1) end gap,
          extract(epoch from now() - max(o.created_at)) / 86400 idle
        from ord o where o.ps in ('paid', 'completed', 'confirmed') group by 1)
    select jsonb_build_object(
      'bag', coalesce((select jsonb_agg(to_jsonb(x) order by x.at desc) from (select w.*, b.at, b.items from bag_m b join who w using (user_id) order by b.at desc limit 50) x), '[]'::jsonb),
      'looking', coalesce((select jsonb_agg(to_jsonb(x) order by x.visits desc, x.views desc, x.at desc) from (select w.*, l.at, l.mv visits, l.tv views, l.items from look_m l join who w using (user_id) order by l.mv desc, l.tv desc, l.at desc limit 50) x), '[]'::jsonb),
      'best', coalesce((select jsonb_agg(to_jsonb(x) order by x.spent desc) from (select w.*, c.orders, c.spent, c.last_at at, round(c.gap::numeric, 0) gap from cust c join who w using (user_id) order by c.spent desc limit 100) x), '[]'::jsonb),
      -- quiet: past one and a half times their usual gap (never sooner than 14 days), or 30 days after a single order
      'quiet', coalesce((select jsonb_agg(to_jsonb(x) order by x.spent desc) from (select w.*, c.orders, c.spent, c.last_at at, round(c.gap::numeric, 0) gap, floor(c.idle) idle from cust c join who w using (user_id)
          where c.idle > case when c.orders > 1 then greatest(14, c.gap * 1.5) else 30 end order by c.spent desc limit 100) x), '[]'::jsonb)));
end $function$;

create or replace function public.ppu_member_timeline(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = 'P0001'; end if;
  return (
    with dev as (select visitor from public.pst_web_events where user_id is not null and visitor in (select visitor from public.pst_web_events where user_id = p_user) group by 1 having count(distinct user_id) = 1),
    ev as (select e.at, e.event, e.session, e.path, e.product_key, e.qty, e.term, e.device, e.app from public.pst_web_events e
        where e.at > now() - interval '90 days' and (e.user_id = p_user or (e.user_id is null and e.visitor in (select visitor from dev))) order by e.at desc limit 400)
    select jsonb_build_object(
      'person', (select to_jsonb(w) from public.ppu_person(p_user) w),
      'joined', (select u.created_at from auth.users u where u.id = p_user),
      'events', coalesce((select jsonb_agg(to_jsonb(ev) order by ev.at desc) from ev), '[]'::jsonb),
      'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'no', o.order_number, 'at', o.created_at, 'total', o.total,
          'status', coalesce(o.order_status, o.status), 'paid', lower(coalesce(o.payment_status, '')) in ('paid', 'completed', 'confirmed'),
          'items', (select string_agg(concat_ws(' ', i.product_name, i.product_strength) || ' ×' || i.quantity, ', ' order by i.created_at) from public.order_items i where i.order_id = o.id)) order by o.created_at desc)
        from public.orders o where o.customer_id = p_user), '[]'::jsonb)));
end $function$;

revoke all on function public.ppu_insights_people(integer), public.ppu_member_timeline(uuid) from public, anon;
grant execute on function public.ppu_insights_people(integer), public.ppu_member_timeline(uuid) to authenticated, service_role;
