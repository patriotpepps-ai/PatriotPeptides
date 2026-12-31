-- Dec 31 2026 (Jeff): the welcome pop-up shows to everyone 20 seconds in. For someone signed in, this says whether WELCOME10
-- would work for them: no paid order yet, code not used yet, and not a Vendor, Partner or Business Partner.
create or replace function public.ppu_welcome_ok() returns boolean
language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and public.ppu_gift_allowed(auth.uid())
     and not public.pst_user_has_prior_real_order(auth.uid(), auth.jwt() ->> 'email')
     and not exists (select 1 from public.admin_users a where a.user_id = auth.uid())
     and exists (select 1 from public.discount_codes d where d.code = 'WELCOME10' and d.active)
     and not exists (select 1 from public.discount_usage u join public.discount_codes d on d.id = u.discount_id
                     where d.code = 'WELCOME10' and lower(trim(coalesce(u.customer_email, ''))) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
revoke all on function public.ppu_welcome_ok() from public, anon;
grant execute on function public.ppu_welcome_ok() to authenticated, service_role;
