-- Automatic branded welcome email on new account signup (Dec 20 2026).
-- Fires on customer_profiles INSERT: handle_new_customer_profile() writes first_name and email
-- from auth.users.raw_user_meta_data on every signup. Missing first_name is handled as "there"
-- by ppu-send-welcome. Dedup: ppu_welcome_emails.user_id primary key.
-- Internal auth: x-hook-key from pst_app_secrets, same pattern as ppu-owner-push / ppu-credit-remind.

create extension if not exists pg_net;

create table if not exists public.ppu_welcome_emails (
  user_id uuid primary key references public.customer_profiles(user_id) on delete cascade,
  email text not null,
  first_name text,
  status text not null default 'pending',
  email_id text,
  error text,
  staging boolean not null default false,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ppu_welcome_emails_status_check check (status in ('pending', 'sending', 'sent', 'failed'))
);

alter table public.ppu_welcome_emails enable row level security;
revoke all on table public.ppu_welcome_emails from public, anon, authenticated;
grant select, insert, update on table public.ppu_welcome_emails to service_role;

create or replace function public.ppu_welcome_email_on_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  hk text;
  addr text;
begin
  addr := lower(btrim(coalesce(new.email, '')));
  if addr = '' or addr !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return new;
  end if;
  begin
    select s.value into hk from public.pst_app_secrets s where s.key = 'hook_key';
    perform net.http_post(
      url := 'https://aoovvhbjugmqevwvekku.supabase.co/functions/v1/ppu-send-welcome',
      body := jsonb_build_object('user_id', new.user_id),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-key', coalesce(hk, '')),
      timeout_milliseconds := 12000
    );
  exception when others then
    raise warning 'welcome email skipped: %', sqlerrm;
  end;
  return new;
end;
$$;

revoke all on function public.ppu_welcome_email_on_profile() from public, anon, authenticated;
grant execute on function public.ppu_welcome_email_on_profile() to service_role;

drop trigger if exists ppu_welcome_email_on_profile_trg on public.customer_profiles;
create trigger ppu_welcome_email_on_profile_trg
  after insert on public.customer_profiles
  for each row execute function public.ppu_welcome_email_on_profile();
