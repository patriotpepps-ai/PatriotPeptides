-- Dec 31 2026 (Jeff): Partner and Vendor price lists stay in order by product, then smallest size to largest.
-- Items added later used to land at the bottom, so sizes of one product were split up. Sold-each items (pens, cartridges) go last.
-- Only "sort" changes: never a price, a name or what's switched on.
create collation if not exists public.ppu_natural (provider = icu, locale = 'en-u-kn-true');

create or replace function public.ppu_price_order() returns trigger language plpgsql set search_path to '' as $f$
begin
  update public.ppu_partner_prices p set sort = r.n
  from (select id, (row_number() over (partition by tier order by (coalesce(pack, 10) = 1),
      regexp_replace(upper(btrim(name)), 'PP-', '', 'g') collate public.ppu_natural,
      (substring(amount from '[0-9.]+') is null), lower(regexp_replace(coalesce(amount, ''), '[0-9. ]', '', 'g')), substring(amount from '[0-9]*\.?[0-9]+')::numeric, sku))::int - 1 as n
    from public.ppu_partner_prices) r
  where r.id = p.id and p.sort is distinct from r.n;
  return null;
end $f$;
revoke all on function public.ppu_price_order() from public, anon, authenticated;

drop trigger if exists ppu_price_order on public.ppu_partner_prices;
create trigger ppu_price_order after insert or update of name, amount, pack on public.ppu_partner_prices
  for each statement execute function public.ppu_price_order();

update public.ppu_partner_prices set name = name where false; -- puts the current lists in order
