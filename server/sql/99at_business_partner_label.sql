-- Dec 24 2026 (Jeff): an approved Business Partner who also has a regular store account is labelled "Business Partner" in Insights, not "Customer".
create or replace function public.ppu_person(p_user uuid) returns table(name text, email text, kind text)
language sql stable security definer set search_path to '' as $$
  select coalesce(nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), ''), nullif(btrim(p.name), ''), nullif(btrim(b.name), ''),
           nullif(btrim(u.raw_user_meta_data->>'full_name'), ''), nullif(btrim(u.raw_user_meta_data->>'name'), '')),
         coalesce(nullif(c.email, ''), u.email::text, p.email, b.email),
         case when exists (select 1 from public.admin_users a where a.user_id = u.id and coalesce(a.is_active, true)) then 'Owner'
              when p.id is not null then coalesce((select t.name from public.ppu_partner_tiers t where t.id = p.tier), 'Partner')
              when b.user_id is not null and (b.status = 'approved' or c.user_id is null) then 'Business Partner' else 'Customer' end
    from auth.users u left join public.customer_profiles c on c.user_id = u.id
    left join lateral (select * from public.ppu_partners x where x.user_id = u.id and x.status = 'active' limit 1) p on true
    left join bp.members b on b.user_id = u.id
   where u.id = p_user limit 1 $$;
