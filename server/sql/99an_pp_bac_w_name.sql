-- Dec 23 2026 (Jeff): "I never want to use water. It should be pp-bac-w". Same product, same prices, names and wording only.
-- Sterile Water becomes PP-STR-W, the name it already has in the catalog. Past orders, sent POs and suppliers' own catalogs keep their wording.
do $do$ declare d text := pg_get_functiondef('public.ppu_partner_stats()'::regprocedure); n text; begin -- the monthly minimum skips it by name, so teach it the new names first
  if position('-w\M' in d) = 0 then
    n := replace(d, $q$!~* 'water'$q$, $q$!~* '(water|\m(bac|str|aa)-w\M)'$q$);
    if n = d then raise exception 'ppu_partner_stats text not found'; end if; execute n;
  end if; end $do$;
update public.ppu_partner_prices set name = 'PP-BAC-W', updated_at = now() where name ~* '^bac water$';
update public.ppu_partner_prices set name = 'PP-STR-W', updated_at = now() where name ~* '^sterile water$';
update bp.products set name = 'PP-BAC-W' where name ~* '^bac water$';
update public.ppu_tests set compound = 'PP-BAC-W' where compound ~* '^bac water$';
update public.site_promotions set title = regexp_replace(title, 'BAC water', 'PP-BAC-W', 'gi'), body = regexp_replace(body, 'BAC water', 'PP-BAC-W', 'gi') where title ~* 'water' or body ~* 'water';
update public.market_promos set title = regexp_replace(title, 'BAC water', 'PP-BAC-W', 'gi'), body = regexp_replace(body, 'BAC water', 'PP-BAC-W', 'gi') where vendor_id = 'patriot';
update public.product_catalog set research_summary = replace(research_summary, 'Bacteriostatic Water is', 'PP-BAC-W is') where product_key in ('BAC-W-3ML', 'BAC-W-10ML');
