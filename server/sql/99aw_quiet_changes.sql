-- Dec 24 2026 (Jeff): "Quiet changes" switch in the owner app. While an owner has it on, the changes that owner makes
-- don't send phone alerts, bell notes, welcome emails or group alerts. Off for everyone until switched on.
-- It only looks at who is making the change, so what customers do themselves and the timed jobs work as always.
create table if not exists public.ppu_quiet_changes (user_id uuid primary key, is_on boolean not null default false, updated_at timestamptz not null default now());
alter table public.ppu_quiet_changes enable row level security;
revoke all on public.ppu_quiet_changes from anon, authenticated;

create or replace function public.ppu_quiet_on() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ppu_quiet_changes q join public.admin_users a on a.user_id = q.user_id and coalesce(a.is_active, true)
                 where q.user_id = auth.uid() and q.is_on);
$$;
revoke all on function public.ppu_quiet_on() from public, anon, authenticated;

create or replace function public.ppu_quiet(p_on boolean default null) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = 'P0001'; end if;
  if p_on is not null then
    insert into public.ppu_quiet_changes (user_id, is_on) values (auth.uid(), p_on)
      on conflict (user_id) do update set is_on = excluded.is_on, updated_at = now();
  end if;
  return public.ppu_quiet_on();
end $$;
revoke all on function public.ppu_quiet(boolean) from public, anon;
grant execute on function public.ppu_quiet(boolean) to authenticated;

-- small, checked edits to the functions that notify people
do $do$
declare r record; d text; n text;
begin
  for r in select * from (values
    ('pst_notify_hook', E'  begin\n    select value into hk', E'  if tg_op = \'UPDATE\' and public.ppu_quiet_on() then return new; end if; -- Quiet changes\n  begin\n    select value into hk'),
    ('ppu_welcome_email_on_profile', E'  addr := lower(btrim(', E'  if public.ppu_quiet_on() then return new; end if; -- Quiet changes\n  addr := lower(btrim('),
    ('ppu_referral_reward', E'    insert into public.pst_inbox (user_id, role, kind, title, body, url)\n      values (r.user_id,', E'    if public.ppu_quiet_on() then return new; end if; -- Quiet changes: the credit is saved, no note\n    insert into public.pst_inbox (user_id, role, kind, title, body, url)\n      values (r.user_id,'),
    ('ppu_wholesale_decide', E'    insert into public.pst_inbox (user_id, role, kind, title, body, url)\n      values (a.user_id, \'customer\', \'reminder\', \'Your wholesale account is approved\', \'Open your partner page to see wholesale pricing and order.\', \'vendor.html\');',
      E'    if not public.ppu_quiet_on() then -- Quiet changes\n      insert into public.pst_inbox (user_id, role, kind, title, body, url)\n        values (a.user_id, \'customer\', \'reminder\', \'Your wholesale account is approved\', \'Open your partner page to see wholesale pricing and order.\', \'vendor.html\');\n    end if;'),
    ('ppu_group_coop_hook', E'  begin\n    insert into public.ppu_coop_outbox', E'  if public.ppu_quiet_on() then -- Quiet changes: written down as done, never sent\n    insert into public.ppu_coop_outbox (alert_id, event, payload, status, last_error) values (\'ppu-group-\' || new.id, ev, public.ppu_coop_payload(new, ev), \'sent\', \'quiet: not sent\');\n    return new;\n  end if;\n  begin\n    insert into public.ppu_coop_outbox')
  ) v(f, a, b) loop
    select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.f;
    if position('ppu_quiet_on' in d) > 0 then continue; end if;
    if (length(d) - length(replace(d, r.a, ''))) / length(r.a) <> 1 then raise exception 'quiet: % has changed, check it by hand', r.f; end if;
    execute replace(d, r.a, r.b);
  end loop;
end $do$;
