-- Dec 22 2026 (Jeff): Business Partners can ask for a test. It comes to him (bell + push, owner.html#tests) and he schedules it from
-- Partners > Tests, which posts it for everyone to join. Safe to re-run.
create table if not exists bp.test_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references bp.members(user_id) on delete cascade,
  product text not null, strength text, note text,
  status text not null default 'new' check (status in ('new','scheduled','dismissed')),
  test_id uuid references public.ppu_tests(id) on delete set null,
  created_at timestamptz not null default now());
create index if not exists test_requests_user on bp.test_requests (user_id, status);
create index if not exists test_requests_test on bp.test_requests (test_id);
alter table bp.test_requests enable row level security;
revoke all on bp.test_requests from public, anon, authenticated;

-- p null = just list mine that are still waiting
create or replace function public.bp_test_request(p jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m bp.members; r bp.test_requests; hk text; v_title text; v_body text;
begin
  select * into m from bp.members where user_id = auth.uid() and status = 'approved';
  if m.user_id is null then
    if p is null then return '[]'::jsonb; end if;
    raise exception 'Your Business Partner account isn''t approved yet.' using errcode = 'P0001';
  end if;
  if p is not null then
    perform pg_advisory_xact_lock(hashtext('bp_test_request'), hashtext(m.user_id::text));
    if (select count(*) from bp.test_requests where user_id = m.user_id and status = 'new') >= 10 then raise exception 'You have 10 requests waiting already. We''ll get to those first.' using errcode = 'P0001'; end if;
    insert into bp.test_requests (user_id, product, strength, note) values (m.user_id, bp.txt(p->>'product', 'Product', true, 80), bp.txt(p->>'strength', 'Strength', false, 40), bp.txt(p->>'note', 'Note', false, 500)) returning * into r;
    v_title := 'Test request · ' || concat_ws(' ', r.product, r.strength); v_body := m.name || coalesce(' · ' || r.note, '');
    begin
      insert into public.pst_inbox (user_id, role, kind, title, body, url) values (null, 'owner', 'business_partner', left(v_title, 160), left(v_body, 400), 'owner.html#tests');
      select value into hk from public.pst_app_secrets where key = 'hook_key';
      perform net.http_post(url := 'https://aoovvhbjugmqevwvekku.supabase.co/functions/v1/ppu-owner-push',
        body := jsonb_build_object('field', 'requests', 'title', left(v_title, 160), 'body', left(v_body, 400), 'url', 'owner.html#tests', 'tag', 'testreq-' || left(r.id::text, 8)),
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-key', coalesce(hk, '')), timeout_milliseconds := 8000);
    exception when others then raise warning 'test request alert skipped: %', sqlerrm; end;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('product', product, 'strength', strength) order by created_at) from bp.test_requests where user_id = m.user_id and status = 'new'), '[]'::jsonb);
end $$;

create or replace function public.bp_admin_test_requests() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform bp.need_owner();
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', m.name, 'product', r.product, 'strength', r.strength, 'note', r.note, 'created_at', r.created_at) order by r.created_at)
    from bp.test_requests r join bp.members m on m.user_id = r.user_id where r.status = 'new'), '[]'::jsonb);
end $$;
create or replace function public.bp_admin_test_request(p_id uuid, p_status text, p_test uuid default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform bp.need_owner();
  update bp.test_requests set status = p_status, test_id = p_test where id = p_id;
end $$;

revoke all on function public.bp_test_request(jsonb), public.bp_admin_test_requests(), public.bp_admin_test_request(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.bp_test_request(jsonb), public.bp_admin_test_requests(), public.bp_admin_test_request(uuid, text, uuid) to authenticated;
