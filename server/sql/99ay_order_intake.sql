-- Dec 27 2026 (Jeff): orders a vendor emails in wait here as drafts until the owner approves them.
-- Nothing is ordered, charged or sent by an email. Approving opens the custom order screen, filled in.
create table if not exists public.ppu_intake_senders (
  email text primary key check (email = lower(btrim(email))),
  name text not null,
  tier integer not null,            -- which price list their items are read against
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.ppu_order_intake (
  id uuid primary key default gen_random_uuid(),
  email_id text not null unique,    -- the same email twice is saved once
  from_email text not null, sender_name text, subject text, body text,
  items jsonb not null default '[]'::jsonb, unread jsonb not null default '[]'::jsonb, files integer not null default 0,
  status text not null default 'new' check (status in ('new', 'ordered', 'deleted', 'blocked')),
  order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists ppu_order_intake_new on public.ppu_order_intake(created_at desc) where status = 'new';
create index if not exists ppu_order_intake_order on public.ppu_order_intake(order_id);
alter table public.ppu_intake_senders enable row level security;
alter table public.ppu_order_intake enable row level security;
revoke all on public.ppu_intake_senders, public.ppu_order_intake from anon, authenticated;
grant select on public.ppu_intake_senders, public.ppu_order_intake to authenticated;
grant all on public.ppu_intake_senders, public.ppu_order_intake to service_role;
drop policy if exists ppu_intake_senders_owner on public.ppu_intake_senders;
create policy ppu_intake_senders_owner on public.ppu_intake_senders for select to authenticated using ((select public.ppu_is_owner()));
drop policy if exists ppu_order_intake_owner on public.ppu_order_intake;
create policy ppu_order_intake_owner on public.ppu_order_intake for select to authenticated using ((select public.ppu_is_owner()));

-- called by the ppu-order-intake function only
create or replace function public.ppu_order_intake_add(p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare s public.ppu_intake_senders; v_from text := lower(btrim(coalesce(p->>'from', ''))); v_id uuid; v_n integer; v_title text; v_body text; hk text;
begin
  if coalesce(p->>'email_id', '') = '' or v_from = '' then raise exception 'missing email' using errcode = 'P0001'; end if;
  select * into s from public.ppu_intake_senders where email = v_from and active;
  if not found then
    delete from public.ppu_order_intake where status = 'blocked' and created_at < now() - interval '30 days';
    insert into public.ppu_order_intake(email_id, from_email, subject, status) values (p->>'email_id', left(v_from, 200), left(p->>'subject', 300), 'blocked') on conflict (email_id) do nothing;
    return;
  end if;
  insert into public.ppu_order_intake(email_id, from_email, sender_name, subject, body, items, unread, files)
  values (p->>'email_id', v_from, s.name, left(p->>'subject', 300), left(p->>'body', 20000), coalesce(p->'items', '[]'::jsonb), coalesce(p->'unread', '[]'::jsonb), coalesce((p->>'files')::integer, 0))
  on conflict (email_id) do nothing returning id into v_id;
  if v_id is null then return; end if;
  select jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) into v_n;
  v_title := 'Emailed order from ' || s.name;
  v_body := case when v_n = 0 then 'Open it to read the email' else (select string_agg((x->>'qty') || '× ' || (x->>'name'), ', ') from jsonb_array_elements(p->'items') x) end || '. Waiting for your approval.';
  insert into public.pst_inbox(user_id, role, kind, title, body, url) values (null, 'owner', 'order_intake', left(v_title, 160), left(v_body, 400), 'owner.html');
  begin
    select value into hk from public.pst_app_secrets where key = 'hook_key';
    perform net.http_post(url := 'https://aoovvhbjugmqevwvekku.supabase.co/functions/v1/ppu-owner-push',
      body := jsonb_build_object('field', 'new_orders', 'title', v_title, 'body', v_body, 'url', 'owner.html', 'tag', 'intake-' || left(v_id::text, 8)),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-key', coalesce(hk, '')), timeout_milliseconds := 8000);
  exception when others then raise warning 'intake alert skipped: %', sqlerrm; end;
end $$;
revoke all on function public.ppu_order_intake_add(jsonb) from public, anon, authenticated;
grant execute on function public.ppu_order_intake_add(jsonb) to service_role;

-- the owner approved it (with the order it became) or deleted it. 'new' puts a deleted one back.
create or replace function public.ppu_order_intake_set(p_id uuid, p_status text, p_order uuid default null) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is null or not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = 'P0001'; end if;
  if p_status not in ('new', 'ordered', 'deleted') or (p_status = 'ordered') <> (p_order is not null) then raise exception 'That didn''t work. Refresh and try again.' using errcode = 'P0001'; end if;
  update public.ppu_order_intake set status = p_status, order_id = p_order, updated_at = now()
    where id = p_id and status = case when p_status = 'new' then 'deleted' else 'new' end;
  if not found then raise exception 'That emailed order was already handled.' using errcode = 'P0001'; end if;
end $$;
revoke all on function public.ppu_order_intake_set(uuid, text, uuid) from public, anon;
grant execute on function public.ppu_order_intake_set(uuid, text, uuid) to authenticated;
