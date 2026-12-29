-- Dec 23 2026 (Jeff): join lab tests as the store owner, from the owner app, without a partner or Business Partner login.
-- One row = the store is in that test. Counted with everyone else (bp.test_people), shown only in the owner app as "You".
create table if not exists public.ppu_test_owner (
  test_id uuid primary key references public.ppu_tests(id) on delete cascade,
  joined_at timestamptz not null default now(),
  paid boolean not null default false);
alter table public.ppu_test_owner enable row level security;
revoke all on public.ppu_test_owner from public, anon, authenticated;
grant select, insert, update, delete on public.ppu_test_owner to authenticated;
grant all on public.ppu_test_owner to service_role;
drop policy if exists "owners only" on public.ppu_test_owner;
create policy "owners only" on public.ppu_test_owner for all to authenticated using ((select public.ppu_is_owner())) with check ((select public.ppu_is_owner()));

create or replace function bp.test_people(p_test uuid) returns bigint language sql stable security definer set search_path to '' as $$
  select (select count(*) from public.ppu_test_members where test_id = p_test) + (select count(*) from bp.test_joins where test_id = p_test) + (select count(*) from public.ppu_test_owner where test_id = p_test) $$;

-- the spot limits and the join alert count the owner too (edits the live functions in place; stops if the text isn't there)
do $do$
declare r record; d text; n text;
begin
  for r in select * from (values
    ('public.bp_test_join(uuid,boolean)', 'where test_id = t.id and user_id <> auth.uid()) into n', 'where test_id = t.id and user_id <> auth.uid()) + (select count(*) from public.ppu_test_owner where test_id = t.id) into n'),
    ('public.ppu_test_join(uuid,boolean)', '(select count(*) from bp.test_joins where test_id = t.id) into n', '(select count(*) from bp.test_joins where test_id = t.id) + (select count(*) from public.ppu_test_owner where test_id = t.id) into n'),
    ('bp.test_join_alert(uuid,uuid,text,text,boolean)', 'select (select count(*) from public.ppu_test_members where test_id = p_test) + (select count(*) from bp.test_joins where test_id = p_test) into v_n', 'select bp.test_people(p_test) into v_n')) v(f, a, b)
  loop
    d := pg_get_functiondef(r.f::regprocedure);
    if position(r.b in d) > 0 then continue; end if;
    n := replace(d, r.a, r.b);
    if n = d then raise exception 'Text not found in %', r.f; end if;
    execute n;
  end loop;
end $do$;

-- "Everybody else can see that the owner is in on the test as well": owner_in on both partner pages and the owner's view of them
do $do$
declare r record; d text; n text;
begin
  for r in select * from (values ('bp.tests_json(uuid)'), ('public.ppu_tests_mine()'), ('public.ppu_view_as(text)')) v(f)
  loop
    d := pg_get_functiondef(r.f::regprocedure);
    if position('owner_in' in d) > 0 then continue; end if;
    n := replace(d, '''people'', n.n,', '''people'', n.n, ''owner_in'', exists (select 1 from public.ppu_test_owner w where w.test_id = t.id),');
    if n = d then raise exception 'Text not found in %', r.f; end if;
    execute n;
  end loop;
end $do$;
