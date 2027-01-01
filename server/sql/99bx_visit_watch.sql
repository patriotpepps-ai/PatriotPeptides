-- Jan 1 2027 (Jeff): "tell me when this customer comes back". One row per person to watch, until a set time.
-- Who is being watched is in the table only, never in this file.
create table if not exists public.ppu_visit_watch (
  user_id uuid primary key,
  label text not null,
  note text,
  until timestamptz not null,
  last_alert_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.ppu_visit_watch enable row level security;
revoke all on public.ppu_visit_watch from anon, authenticated;

create or replace function public.ppu_visit_watch_alert() returns trigger
language plpgsql security definer set search_path to '' as $$
declare w public.ppu_visit_watch; v_title text; v_body text; hk text;
begin
  -- at most one alert per visit: quiet for 30 minutes after each one
  update public.ppu_visit_watch x set last_alert_at = now()
   where x.until > now() and (x.last_alert_at is null or x.last_alert_at < now() - interval '30 minutes')
     and (x.user_id = new.user_id or (new.user_id is null and x.user_id = (select b.user_id from public.ppu_bags b where b.visitor = new.visitor)))
  returning * into w;
  if w.user_id is null then return new; end if;
  v_title := left(w.label || ' is back on the site', 160);
  v_body := left(coalesce(w.note, 'They just opened the site.'), 400);
  insert into public.pst_inbox (user_id, role, kind, title, body, url) values (null, 'owner', 'visit_watch', v_title, v_body, 'owner.html');
  select value into hk from public.pst_app_secrets where key = 'hook_key';
  perform net.http_post(url := 'https://aoovvhbjugmqevwvekku.supabase.co/functions/v1/ppu-owner-push',
    body := jsonb_build_object('field', 'new_orders', 'title', v_title, 'body', v_body, 'url', 'owner.html', 'tag', 'visit-' || left(w.user_id::text, 8)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-key', coalesce(hk, '')), timeout_milliseconds := 8000);
  return new;
exception when others then raise warning 'visit watch skipped: %', sqlerrm; return new; -- never gets in the way of the site
end $$;
revoke execute on function public.ppu_visit_watch_alert() from public, anon, authenticated;
drop trigger if exists ppu_visit_watch_alert on public.pst_web_events;
create trigger ppu_visit_watch_alert after insert on public.pst_web_events for each row execute function public.ppu_visit_watch_alert();
