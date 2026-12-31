-- Dec 31 2026 (Jeff): shoppers can write back to a pop-up he sends from Insights (99bf). The reply goes to his bell and phone
-- (ppu-owner-push, "messages" switch) and to the Messages card in Insights, where he answers with another pop-up.
create table if not exists public.ppu_popup_replies (
  id uuid primary key default gen_random_uuid(),
  popup_id uuid not null references public.ppu_popups(id) on delete cascade,
  body text not null check (length(body) between 1 and 500),
  created_at timestamptz not null default now(), read_at timestamptz
);
create index if not exists ppu_popup_replies_popup on public.ppu_popup_replies(popup_id, created_at);
alter table public.ppu_popup_replies enable row level security;
revoke all on public.ppu_popup_replies from public, anon, authenticated;
grant all on public.ppu_popup_replies to service_role;

-- Only the member or browser the pop-up was sent to can answer it, for 7 days, and at most 20 replies a day.
create or replace function public.ppu_popup_reply(p_id uuid, p_visitor text, p_body text) returns void
language plpgsql security definer set search_path to '' as $$
declare m public.ppu_popups; v_body text := btrim(coalesce(p_body, ''), E' \t\r\n'); v_who text; hk text;
begin
  if v_body = '' then raise exception 'Type a message first.' using errcode = 'P0001'; end if;
  if length(v_body) > 500 then raise exception 'Keep it under 500 characters.' using errcode = 'P0001'; end if;
  select * into m from public.ppu_popups where id = p_id and (user_id = auth.uid() or visitor = p_visitor) and created_at > now() - interval '7 days';
  if m.id is null then raise exception 'This message can''t be answered any more.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended(coalesce(m.user_id::text, m.visitor), 0));
  if (select count(*) from public.ppu_popup_replies r join public.ppu_popups x on x.id = r.popup_id
       where r.created_at > now() - interval '1 day' and (x.user_id = m.user_id or x.visitor = m.visitor)) >= 20 then
    raise exception 'That''s a lot of messages. Please use the Contact page.' using errcode = 'P0001'; end if;
  insert into public.ppu_popup_replies(popup_id, body) values (m.id, v_body);
  update public.ppu_popups set seen_at = coalesce(seen_at, now()) where id = m.id;
  begin
    select coalesce(nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), ''), c.email) into v_who from public.customer_profiles c where c.user_id = m.user_id limit 1;
    v_who := coalesce(v_who, 'A visitor');
    insert into public.pst_inbox (user_id, role, kind, title, body, url) values (null, 'owner', 'message', left(v_who || ' wrote back', 160), left(v_body, 400), 'owner.html#insights');
    select value into hk from public.pst_app_secrets where key = 'hook_key';
    perform net.http_post(url := 'https://aoovvhbjugmqevwvekku.supabase.co/functions/v1/ppu-owner-push',
      body := jsonb_build_object('field', 'messages', 'title', left(v_who || ' wrote back', 160), 'body', left(v_body, 400), 'url', 'owner.html#insights', 'tag', 'popup-' || left(m.id::text, 8)),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-key', coalesce(hk, '')), timeout_milliseconds := 8000);
  exception when others then raise warning 'popup reply alert skipped: %', sqlerrm; end;
end $$;

-- Jeff's side: people who wrote back in the last 14 days, and one conversation (opening it marks the replies read).
create or replace function public.ppu_popup_threads() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = 'P0001'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(t) order by t.last_at desc), '[]'::jsonb) from (
    select m.user_id, m.visitor, max(r.created_at) last_at, count(*) filter (where r.read_at is null) unread,
      (array_agg(r.body order by r.created_at desc))[1] last_body,
      (select coalesce(nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), ''), c.email) from public.customer_profiles c where c.user_id = m.user_id limit 1) name
      from public.ppu_popup_replies r join public.ppu_popups m on m.id = r.popup_id
     where r.created_at > now() - interval '14 days' group by m.user_id, m.visitor order by 3 desc limit 30) t);
end $$;

create or replace function public.ppu_popup_thread(p_user uuid, p_visitor text) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = 'P0001'; end if;
  update public.ppu_popup_replies r set read_at = now() from public.ppu_popups m
   where m.id = r.popup_id and r.read_at is null and (m.user_id = p_user or (p_user is null and m.visitor = p_visitor));
  return (select coalesce(jsonb_agg(to_jsonb(t) order by t.at), '[]'::jsonb) from (
    select * from (
      select true mine, m.body, m.created_at at, m.seen_at from public.ppu_popups m where (m.user_id = p_user or (p_user is null and m.visitor = p_visitor))
      union all
      select false, r.body, r.created_at, null from public.ppu_popup_replies r join public.ppu_popups m on m.id = r.popup_id where (m.user_id = p_user or (p_user is null and m.visitor = p_visitor))
    ) a order by a.at desc limit 60) t);
end $$;

revoke all on function public.ppu_popup_reply(uuid, text, text), public.ppu_popup_threads(), public.ppu_popup_thread(uuid, text) from public, anon, authenticated;
grant execute on function public.ppu_popup_reply(uuid, text, text) to anon, authenticated, service_role;
grant execute on function public.ppu_popup_threads(), public.ppu_popup_thread(uuid, text) to authenticated, service_role;
