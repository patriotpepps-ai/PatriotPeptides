-- Dec 23 2026: the partner page and the Business Partners page show the same tests, in the same order, with one shared headcount.
-- Before, a test whose join-by time had passed stayed on the partner page (as Closed) but vanished from the Business Partners page.
create or replace function bp.test_people(p_test uuid) returns bigint language sql stable security definer set search_path to '' as $$
  select (select count(*) from public.ppu_test_members where test_id = p_test) + (select count(*) from bp.test_joins where test_id = p_test) $$;
revoke all on function bp.test_people(uuid) from public;

create or replace function bp.tests_json(p_user uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', coalesce(nullif(btrim(concat_ws(' ', t.compound, t.strength)), ''), t.title), 'tests', t.tests,
      'test_week', t.test_week, 'join_by', t.join_by, 'open', o.open, 'joined', j.test_id is not null, 'locked', coalesce(j.paid, false), 'people', n.n,
      'full', j.test_id is null and t.max_spots is not null and t.max_spots <= n.n,
      'results_url', case when j.test_id is not null then t.results_url end) order by o.open desc, t.test_week, t.created_at), '[]'::jsonb)
  from public.ppu_tests t left join bp.test_joins j on j.test_id = t.id and j.user_id = p_user
  cross join lateral (select t.status = 'open' and (t.join_by is null or now() < t.join_by) as open) o
  cross join lateral (select bp.test_people(t.id) as n) n
  where t.status <> 'cancelled' and (t.status = 'open' or j.test_id is not null) and t.created_at > now() - interval '120 days' $$;

create or replace function public.ppu_tests_mine() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me public.ppu_partners; tz text := 'America/Chicago'; m0 timestamptz := date_trunc('month', now() at time zone tz) at time zone tz;
begin
  me := public.ppu_group_me();
  if me.id is null then return jsonb_build_object('tests', '[]'::jsonb); end if;
  return jsonb_build_object(
    'tests', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'compound', t.compound, 'strength', t.strength, 'lab', t.lab, 'tests', t.tests,
        'note', t.note, 'cost_each', t.cost_each, 'test_week', t.test_week, 'join_by', t.join_by, 'status', t.status, 'open', o.open, 'people', n.n,
        'spots_left', case when t.max_spots is null then null else greatest(t.max_spots - n.n, 0) end,
        'joined', mm.test_id is not null, 'joined_at', mm.joined_at, 'paid', mm.paid,
        'sample_code', case when mm.test_id is not null then t.sample_code end,
        'lot_number', case when mm.test_id is not null then (select l.lot_number from public.ppu_lots l where l.id = t.lot_id) end,
        'results_url', case when mm.test_id is not null then t.results_url end, 'results_note', case when mm.test_id is not null then t.results_note end)
      order by o.open desc, t.test_week, t.created_at)
      from public.ppu_tests t left join public.ppu_test_members mm on mm.test_id = t.id and mm.partner_id = me.id
      cross join lateral (select t.status = 'open' and (t.join_by is null or now() < t.join_by) as open) o
      cross join lateral (select bp.test_people(t.id) as n) n
      where t.status <> 'cancelled' and (t.status = 'open' or mm.test_id is not null) and t.created_at > now() - interval '120 days'), '[]'::jsonb),
    'this_month', (select count(*) from public.ppu_test_members x where x.partner_id = me.id and x.joined_at >= m0),
    'last_month', (select count(*) from public.ppu_test_members x where x.partner_id = me.id and x.joined_at >= m0 - interval '1 month' and x.joined_at < m0));
end $$;
