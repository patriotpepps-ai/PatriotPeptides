-- Dec 22 2026 (Jeff): tell the owner (bell + phone) when someone joins or leaves a lab test, from the Business Partners page or the partner page.
-- Only a real change alerts: a repeat tap doesn't.
create or replace function bp.test_join_alert(p_test uuid, p_user uuid, p_who text, p_from text, p_join boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_test text; v_n int; v_title text; v_body text; hk text;
begin
  select coalesce(nullif(btrim(concat_ws(' ', t.compound, t.strength)), ''), t.title) into v_test from public.ppu_tests t where t.id = p_test;
  select (select count(*) from public.ppu_test_members where test_id = p_test) + (select count(*) from bp.test_joins where test_id = p_test) into v_n;
  v_title := left(coalesce(nullif(btrim(p_who), ''), 'Someone') || case when p_join then ' joined a test · ' else ' left a test · ' end || coalesce(v_test, ''), 160);
  v_body := p_from || ' · ' || v_n || case when v_n = 1 then ' person' else ' people' end || ' in this test now';
  insert into public.pst_inbox (user_id, role, kind, title, body, url) values (null, 'owner', 'business_partner', v_title, v_body, 'owner.html#tests');
  select value into hk from public.pst_app_secrets where key = 'hook_key';
  perform net.http_post(url := 'https://aoovvhbjugmqevwvekku.supabase.co/functions/v1/ppu-owner-push',
    body := jsonb_build_object('field', 'requests', 'title', v_title, 'body', v_body, 'url', 'owner.html#tests', 'tag', 'testjoin-' || left(p_test::text, 8) || '-' || left(p_user::text, 8)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-key', coalesce(hk, '')), timeout_milliseconds := 8000);
exception when others then raise warning 'test join alert skipped: %', sqlerrm; end $$;
revoke all on function bp.test_join_alert(uuid, uuid, text, text, boolean) from public, anon, authenticated;

create or replace function public.bp_test_join(p_test uuid, p_join boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.ppu_tests; n int; v_name text;
begin
  select name into v_name from bp.members where user_id = auth.uid() and status = 'approved';
  if not found then raise exception 'Your Business Partner account isn''t approved yet.' using errcode = 'P0001'; end if;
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
  if found then perform bp.test_join_alert(t.id, auth.uid(), v_name, 'Business Partner', p_join); end if;
  return bp.tests_json(auth.uid());
end $$;

create or replace function public.ppu_test_join(p_test uuid, p_join boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.ppu_partners; t public.ppu_tests; n int;
begin
  me := public.ppu_group_me();
  if me.id is null then raise exception 'Only partners and vendors can join tests.' using errcode = 'P0001'; end if;
  select * into t from public.ppu_tests where id = p_test for update;
  if not found or t.status <> 'open' or (t.join_by is not null and now() >= t.join_by) then raise exception 'This test is closed.' using errcode = 'P0001'; end if;
  if p_join then
    if t.max_spots is not null then
      select (select count(*) from public.ppu_test_members where test_id = t.id and partner_id <> me.id) + (select count(*) from bp.test_joins where test_id = t.id) into n;
      if n >= t.max_spots then raise exception 'This test is full.' using errcode = 'P0001'; end if;
    end if;
    insert into public.ppu_test_members (test_id, partner_id) values (t.id, me.id) on conflict do nothing;
  else
    delete from public.ppu_test_members where test_id = t.id and partner_id = me.id and not paid;
  end if;
  if found then perform bp.test_join_alert(t.id, me.id, coalesce(nullif(btrim(me.name), ''), me.email), 'Partner page', p_join); end if;
  return jsonb_build_object('ok', true, 'joined', exists (select 1 from public.ppu_test_members where test_id = t.id and partner_id = me.id));
end $$;
