-- Dec 31 2026 (Jeff): new program for everyone who joins from now on. Partners and Vendors already in the program keep the old terms.
--   old terms: Partner 5 kits, Vendor $1,000, $25 group shipping · new program: Partner 6 kits, Vendor $1,500, $30 group shipping
-- PP-BAC-W, PP-AA-W and per-piece items still don't count as kits. The pages read the numbers from ppu_partner_stats and ppu_partner_ship_fee.
alter table public.ppu_partners add column if not exists old_terms boolean not null default false;
comment on column public.ppu_partners.old_terms is 'Joined before the Dec 31 2026 program: keeps the old minimums and group shipping.';
update public.ppu_partners set old_terms = true where tier in (2, 3);
alter table public.ppu_partner_settings add column if not exists old_ship_fee numeric not null default 25;
update public.ppu_partner_settings set ship_fee = 30, updated_at = now() where id = 1;

create or replace function public.ppu_ship_fee_for(p_partner uuid) returns numeric
language sql stable security definer set search_path to '' as $f$
  select coalesce((select case when (select p.old_terms from public.ppu_partners p where p.id = p_partner) then s.old_ship_fee else s.ship_fee end
                     from public.ppu_partner_settings s where s.id = 1), 30.00)::numeric $f$;
revoke all on function public.ppu_ship_fee_for(uuid) from public, anon, authenticated;

create or replace function public.ppu_partner_ship_fee() returns numeric
language sql stable security definer set search_path to '' as $f$
  select public.ppu_ship_fee_for((select p.id from public.ppu_partners p where p.user_id = auth.uid() limit 1)) $f$;

do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.ppu_group_submit(uuid)'::regprocedure);
  n := replace(d, 'v_split := public.ppu_partner_ship_fee();', 'v_split := public.ppu_ship_fee_for(m.partner_id);'); -- the owner places it, so look up each person
  if n = d then raise exception 'ppu_group_submit did not match'; end if;
  execute n;
  d := pg_get_functiondef('public.ppu_partner_stats()'::regprocedure);
  n := replace(d, 'when pt.tier = 2 then 5 end', 'when pt.tier = 2 then case when pt.old_terms then 5 else 6 end end');
  n := replace(n, 'when pt.tier = 3 then 1000::numeric end', 'when pt.tier = 3 then case when pt.old_terms then 1000::numeric else 1500 end end');
  n := replace(n, '0) < 5 ', '0) < case when pt.old_terms then 5 else 6 end ');
  n := replace(n, '0) < 1000 ', '0) < case when pt.old_terms then 1000 else 1500 end ');
  if (length(n) - length(replace(n, 'pt.old_terms', ''))) / length('pt.old_terms') <> 6 then raise exception 'ppu_partner_stats did not match'; end if;
  execute n;
end $$;
update public.ppu_partner_tiers set blurb = 'Partner: 6+ kits a month.', updated_at = now() where id = 2;
update public.ppu_partner_tiers set blurb = 'Vendor partner: $1,500+ a month.', updated_at = now() where id = 3;
