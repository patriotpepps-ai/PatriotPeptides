-- 99af (Dec 21 2026, Jeff): Tier 2 of the partner program is now called "Partner" (was "Runner"). Name only: prices, access and tiers are unchanged.
update public.ppu_partner_tiers set name = 'Partner', blurb = 'Partner: 5+ kits a month.', updated_at = now() where id = 2 and name = 'Runner';
do $$ declare d text := pg_get_functiondef('public.ppu_test_join(uuid,boolean)'::regprocedure); begin
  execute replace(d, 'Only runners and vendors can join tests.', 'Only partners and vendors can join tests.');
end $$;
