-- Dec 31 2026 (Jeff): monthly minimums go up from January 2027 on. Partner 5 -> 6 kits, Vendor $1,000 -> $1,500. December 2026 is still judged at the old ones.
-- PP-BAC-W, PP-AA-W and per-piece items still don't count as kits. The pages read both numbers from minimum_kits and minimum_spend.
do $$
declare d text := pg_get_functiondef('public.ppu_partner_stats()'::regprocedure); n text;
  cur text := '(select cur from b) >= timestamp ''2027-01-01'''; prv text := '(select prev from b) >= timestamp ''2027-01-01''';
begin
  n := replace(d, 'when pt.tier = 2 then 5 end', format('when pt.tier = 2 then case when %s then 6 else 5 end end', cur));
  n := replace(n, 'when pt.tier = 3 then 1000::numeric end', format('when pt.tier = 3 then case when %s then 1500::numeric else 1000 end end', cur));
  n := replace(n, 'coalesce(v.kits_m, 0) < 5 ', format('coalesce(v.kits_m, 0) < case when %s then 6 else 5 end ', cur));
  n := replace(n, 'coalesce(v.kits_l, 0) < 5 ', format('coalesce(v.kits_l, 0) < case when %s then 6 else 5 end ', prv));
  n := replace(n, 'coalesce(v.spend_m, 0) < 1000 ', format('coalesce(v.spend_m, 0) < case when %s then 1500 else 1000 end ', cur));
  n := replace(n, 'coalesce(v.spend_l, 0) < 1000 ', format('coalesce(v.spend_l, 0) < case when %s then 1500 else 1000 end ', prv));
  if (length(n) - length(replace(n, '2027-01-01', ''))) / 10 <> 6 then raise exception 'ppu_partner_stats did not match'; end if;
  execute n;
end $$;
update public.ppu_partner_tiers set blurb = 'Partner: 6+ kits a month.', updated_at = now() where id = 2;
update public.ppu_partner_tiers set blurb = 'Vendor partner: $1,500+ a month.', updated_at = now() where id = 3;
