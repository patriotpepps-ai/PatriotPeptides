-- Dec 31 2026 (Jeff): the shop's "code saved" note kept showing XMAS10 after it was turned off. 'dead' = a code that exists and
-- is off, expired or used up; 'later' = off now but its sale turns itself on (ppu_auto_promos). Anything else, unknown codes
-- included, gives null, so it can't be used to guess codes that work.
create or replace function public.ppu_code_state(p_code text) returns text
language sql stable security definer set search_path to '' as $$
  select case when exists (select 1 from public.ppu_auto_promos a where a.discount_id = d.id and a.enabled
           and (a.end_date is null or a.end_date >= (now() at time zone 'America/Los_Angeles')::date)) then 'later' else 'dead' end
    from public.discount_codes d where upper(d.code) = upper(trim(p_code))
     and (d.active is not true or (d.expires_at is not null and d.expires_at < now())
      or (coalesce(d.max_uses, 0) > 0 and greatest(coalesce(d.uses, 0), coalesce(d.times_used, 0)) >= d.max_uses)) limit 1;
$$;
revoke all on function public.ppu_code_state(text) from public;
grant execute on function public.ppu_code_state(text) to anon, authenticated, service_role;
