-- Dec 22 2026 (Jeff): Business Partners can join the same lab tests partners and vendors join (Partners > Tests).
-- They only ever get the test itself: what's tested and the dates. No cost, no note, no lab, no names, no head count.
-- Their joins are kept with the rest of the Business Partner records (schema bp, no direct access). Spots count both groups.
-- Safe to re-run.
create table if not exists bp.test_joins (
  test_id uuid not null references public.ppu_tests(id) on delete cascade,
  user_id uuid not null references bp.members(user_id) on delete cascade,
  joined_at timestamptz not null default now(),
  paid boolean not null default false,
  primary key (test_id, user_id));
create index if not exists test_joins_user on bp.test_joins (user_id);
alter table bp.test_joins enable row level security;
revoke all on bp.test_joins from public, anon, authenticated;

create or replace function bp.tests_json(p_user uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', coalesce(nullif(btrim(concat_ws(' ', t.compound, t.strength)), ''), t.title), 'tests', t.tests,
      'test_week', t.test_week, 'join_by', t.join_by, 'open', o.open, 'joined', j.test_id is not null, 'locked', coalesce(j.paid, false),
      'full', j.test_id is null and t.max_spots is not null and t.max_spots <= (select count(*) from public.ppu_test_members x where x.test_id = t.id) + (select count(*) from bp.test_joins x where x.test_id = t.id),
      'results_url', case when j.test_id is not null then t.results_url end) order by t.test_week, t.created_at), '[]'::jsonb)
  from public.ppu_tests t left join bp.test_joins j on j.test_id = t.id and j.user_id = p_user
  cross join lateral (select t.status = 'open' and (t.join_by is null or now() < t.join_by) as open) o
  where t.status <> 'cancelled' and (o.open or j.test_id is not null) and t.created_at > now() - interval '120 days' $$;

create or replace function public.bp_tests() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from bp.members where user_id = auth.uid() and status = 'approved') then return '[]'::jsonb; end if;
  return bp.tests_json(auth.uid());
end $$;

create or replace function public.bp_test_join(p_test uuid, p_join boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.ppu_tests; n int;
begin
  if not exists (select 1 from bp.members where user_id = auth.uid() and status = 'approved') then raise exception 'Your Business Partner account isn''t approved yet.' using errcode = 'P0001'; end if;
  select * into t from public.ppu_tests where id = p_test for update;
  if not found or t.status <> 'open' or (t.join_by is not null and now() >= t.join_by) then raise exception 'This test is closed.' using errcode = 'P0001'; end if;
  if p_join then
    if t.max_spots is not null then
      select (select count(*) from public.ppu_test_members where test_id = t.id) + (select count(*) from bp.test_joins where test_id = t.id and user_id <> auth.uid()) into n;
      if n >= t.max_spots then raise exception 'This test is full.' using errcode = 'P0001'; end if;
    end if;
    insert into bp.test_joins (test_id, user_id) values (t.id, auth.uid()) on conflict do nothing;
  else
    delete from bp.test_joins where test_id = t.id and user_id = auth.uid() and not paid;
  end if;
  return bp.tests_json(auth.uid());
end $$;

-- owner app: who joined, mark paid, take someone off
create or replace function public.bp_admin_test_joins() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform bp.need_owner();
  return coalesce((select jsonb_agg(jsonb_build_object('test_id', j.test_id, 'user_id', j.user_id, 'name', m.name, 'joined_at', j.joined_at, 'paid', j.paid) order by j.joined_at desc)
    from bp.test_joins j join bp.members m on m.user_id = j.user_id), '[]'::jsonb);
end $$;
create or replace function public.bp_admin_test_join(p_test uuid, p_user uuid, p_paid boolean) returns void language plpgsql security definer set search_path = '' as $$
begin -- p_paid null = take them off
  perform bp.need_owner();
  if p_paid is null then delete from bp.test_joins where test_id = p_test and user_id = p_user;
  else update bp.test_joins set paid = p_paid where test_id = p_test and user_id = p_user; end if;
end $$;

revoke all on function bp.tests_json(uuid) from public, anon, authenticated;
revoke all on function public.bp_tests(), public.bp_test_join(uuid, boolean), public.bp_admin_test_joins(), public.bp_admin_test_join(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.bp_tests(), public.bp_test_join(uuid, boolean), public.bp_admin_test_joins(), public.bp_admin_test_join(uuid, uuid, boolean) to authenticated;

-- partners' side: a test's spots now count Business Partners too. Nothing else in these two changes.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.ppu_tests_mine()'::regprocedure);
  if d !~ 'bp\.test_joins' then
    n := replace(d, '(select count(*) from public.ppu_test_members x where x.test_id = t.id), 0)', '(select count(*) from public.ppu_test_members x where x.test_id = t.id) - (select count(*) from bp.test_joins b where b.test_id = t.id), 0)');
    if n = d then raise exception 'ppu_tests_mine is not as expected'; end if; execute n;
  end if;
  d := pg_get_functiondef('public.ppu_test_join(uuid, boolean)'::regprocedure);
  if d !~ 'bp\.test_joins' then
    n := replace(d, 'select count(*) into n from public.ppu_test_members where test_id = t.id and partner_id <> me.id;', 'select (select count(*) from public.ppu_test_members where test_id = t.id and partner_id <> me.id) + (select count(*) from bp.test_joins where test_id = t.id) into n;');
    if n = d then raise exception 'ppu_test_join is not as expected'; end if; execute n;
  end if;
end $$;
