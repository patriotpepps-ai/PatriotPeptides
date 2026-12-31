-- Dec 31 2026 (Jeff): send a pop-up message to someone on the site, from Insights.
-- A message goes to one member (only their own login can read it) or to one browser (visitors who aren't signed in).
-- The store asks for new messages every few seconds while a page is showing. An unread message expires after 24 hours.
create table if not exists public.ppu_popups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  visitor text check (length(visitor) between 8 and 40),
  body text not null check (length(body) between 1 and 300),
  sent_by uuid, created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours', seen_at timestamptz,
  check ((user_id is null) <> (visitor is null))
);
create index if not exists ppu_popups_user on public.ppu_popups(user_id) where seen_at is null;
create index if not exists ppu_popups_visitor on public.ppu_popups(visitor) where seen_at is null;
alter table public.ppu_popups enable row level security;
revoke all on public.ppu_popups from public, anon, authenticated;
grant all on public.ppu_popups to service_role;

create or replace function public.ppu_popup_send(p_user uuid, p_visitor text, p_body text) returns uuid
language plpgsql security definer set search_path to '' as $$
declare v_id uuid; v_body text := trim(regexp_replace(coalesce(p_body, ''), '[ \t]+', ' ', 'g'));
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = 'P0001'; end if;
  if v_body = '' then raise exception 'Type a message first.' using errcode = 'P0001'; end if;
  if length(v_body) > 300 then raise exception 'Keep it under 300 characters.' using errcode = 'P0001'; end if;
  if p_user is not null then
    if not exists (select 1 from auth.users where id = p_user) then raise exception 'That member was not found.' using errcode = 'P0001'; end if;
  elsif not exists (select 1 from public.pst_web_events where visitor = p_visitor) then raise exception 'That visitor was not found.' using errcode = 'P0001'; end if;
  delete from public.ppu_popups where created_at < now() - interval '90 days';
  insert into public.ppu_popups(user_id, visitor, body, sent_by) values (p_user, case when p_user is null then p_visitor end, v_body, auth.uid()) returning id into v_id;
  return v_id;
end $$;

create or replace function public.ppu_popup_status(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = 'P0001'; end if;
  return (select jsonb_build_object('seen_at', seen_at) from public.ppu_popups where id = p_id);
end $$;

-- the oldest unread message for this login or this browser
create or replace function public.ppu_popup_next(p_visitor text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', m.id, 'body', m.body) from public.ppu_popups m
   where m.seen_at is null and m.expires_at > now() and (m.user_id = auth.uid() or m.visitor = p_visitor)
   order by m.created_at limit 1;
$$;

create or replace function public.ppu_popup_seen(p_id uuid, p_visitor text) returns void
language sql security definer set search_path to '' as $$
  update public.ppu_popups set seen_at = now() where id = p_id and seen_at is null and (user_id = auth.uid() or visitor = p_visitor);
$$;

revoke all on function public.ppu_popup_send(uuid, text, text), public.ppu_popup_status(uuid), public.ppu_popup_next(text), public.ppu_popup_seen(uuid, text) from public, anon, authenticated;
grant execute on function public.ppu_popup_send(uuid, text, text), public.ppu_popup_status(uuid) to authenticated, service_role;
grant execute on function public.ppu_popup_next(text), public.ppu_popup_seen(uuid, text) to anon, authenticated, service_role;
