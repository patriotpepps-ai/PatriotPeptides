-- Dec 31 2026 (Jeff): public Partner Program page (partner-program.html). Anyone can see the invitation; the terms only load for people who are signed in.
-- Every applicant has to be approved. Partners and Vendors order half of the monthly minimum the day they join and the rest by the end of that month.
create table if not exists public.ppu_program_terms (id integer primary key default 1 check (id = 1), body jsonb not null, updated_at timestamptz not null default now());
alter table public.ppu_program_terms enable row level security;
drop policy if exists "owner manages program terms" on public.ppu_program_terms;
create policy "owner manages program terms" on public.ppu_program_terms for all to authenticated using (public.ppu_is_owner()) with check (public.ppu_is_owner());
revoke all on public.ppu_program_terms from anon;
-- The wording itself is a row in the table, kept out of this public repository.

create or replace function public.ppu_program_info() returns jsonb
language plpgsql stable security definer set search_path to '' as $f$
begin
  if auth.uid() is null then raise exception 'Sign in to see the program.' using errcode = 'P0001'; end if;
  return (select body from public.ppu_program_terms where id = 1);
end $f$;
revoke all on function public.ppu_program_info() from public, anon;
grant execute on function public.ppu_program_info() to authenticated;

alter table public.ppu_wholesale_applications add column if not exists wants_tier integer check (wants_tier in (1, 2, 3));

do $$
declare d text; n text;
begin
  -- the application carries the tier they picked
  d := pg_get_functiondef('public.ppu_wholesale_apply(jsonb)'::regprocedure);
  n := replace(d, 'interests, notes, agrees_ruo)', 'interests, notes, agrees_ruo, wants_tier)');
  n := replace(n, 'left(p->>''notes'', 1000), true)', 'left(p->>''notes'', 1000), true, case when p->>''wants_tier'' in (''1'', ''2'', ''3'') then (p->>''wants_tier'')::integer end)');
  n := replace(n, '''Wholesale application: '' || a.business_name, coalesce(a.monthly_volume, '''')', '''Partner Program application: '' || a.business_name, coalesce((select ''Wants '' || t.name from public.ppu_partner_tiers t where t.id = a.wants_tier), a.monthly_volume, '''')');
  if (length(n) - length(replace(n, 'wants_tier', ''))) / 10 <> 4 then raise exception 'ppu_wholesale_apply did not match'; end if;
  execute n;
  -- Jeff can approve a Promoter too; the approval message says what to do next
  d := pg_get_functiondef('public.ppu_wholesale_decide(uuid,boolean,integer)'::regprocedure);
  n := replace(d, 'if p_tier not in (2, 3)', 'if p_tier not in (1, 2, 3)');
  n := replace(n, '''From wholesale application ''', '''From Partner Program application ''');
  n := replace(n, '''Your wholesale account is approved'', ''Open your partner page to see wholesale pricing and order.''',
    '''You''''re approved for the Partner Program'', case when p_tier = 1 then ''Open your partner page to see your code.'' else ''Open your partner page to see your price list and place your first order today.'' end');
  if n !~ 'not in \(1, 2, 3\)' or n !~ 'place your first order today' then raise exception 'ppu_wholesale_decide did not match'; end if;
  execute n;
  -- the partner page shows new people what is due to join
  d := pg_get_functiondef('public.ppu_my_partner()'::regprocedure);
  n := replace(d, '''discount_code'', v.discount_code)', '''discount_code'', v.discount_code, ''old_terms'', v.old_terms, ''joined_at'', v.joined_at)');
  if n = d then raise exception 'ppu_my_partner did not match'; end if;
  execute n;
end $$;
