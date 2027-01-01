-- Jan 1 2027 (Jeff): people in the old program (old_terms) keep their own prices. Price changes only reach the new program.
-- old_price = what the old program pays. Empty = same as price. It fills itself in the first time a price changes.
alter table public.ppu_partner_prices add column if not exists old_price numeric check (old_price >= 0);

create or replace function public.ppu_keep_old_price() returns trigger language plpgsql set search_path to '' as $$
begin
  if new.tier in (2, 3) and new.price is distinct from old.price and new.old_price is null then new.old_price := old.price; end if;
  return new;
end $$;
drop trigger if exists ppu_keep_old_price on public.ppu_partner_prices;
create trigger ppu_keep_old_price before update of price on public.ppu_partner_prices for each row execute function public.ppu_keep_old_price();

-- The one place that says what a partner pays for an item.
create or replace function public.ppu_price_for(p_partner uuid, r public.ppu_partner_prices) returns numeric language sql stable security definer set search_path to '' as $$
  select case when (select p.old_terms from public.ppu_partners p where p.id = p_partner) then coalesce(r.old_price, r.price) else r.price + public.ppu_price_add(p_partner, r.name, r.pack::integer) end $$;
revoke all on function public.ppu_price_for(uuid, public.ppu_partner_prices), public.ppu_keep_old_price() from public, anon, authenticated;

-- Every function that added things up itself now asks ppu_price_for.
do $do$
declare f record; d text; n text;
begin
  for f in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('unit_price', 'ppu_group_mine', 'ppu_group_submit', 'ppu_group_notify_owner', 'ppu_partner_place_order', 'ppu_price_list', 'ppu_coop_order') loop
    d := pg_get_functiondef(f.oid);
    n := regexp_replace(d, '\m(pr|r)\.price \+ public\.ppu_price_add\(([a-z_.]+), \1\.name, \1\.pack::integer\)', 'public.ppu_price_for(\2, \1)', 'g');
    if f.proname = 'ppu_price_list' then
      n := replace(replace(replace(n, 'v_old boolean := false;', 'v_old boolean := false; v_keep boolean;'), 'v_old := v_old or v_tier = 4;', 'v_keep := coalesce(v_old, false); v_old := v_old or v_tier = 4;'),
        'r.price + public.ppu_kit_add(v_old,', 'case when v_keep then coalesce(r.old_price, r.price) else r.price end + public.ppu_kit_add(v_old,');
    elsif f.proname = 'ppu_coop_order' then
      n := replace(replace(n, '''price'', v_price.price', '''price'', public.ppu_price_for(me.id, v_price)'), '''price'', pr.price', '''price'', public.ppu_price_for(me.id, pr)');
    end if;
    if n = d and d !~ 'ppu_price_for|v_keep' then raise exception '% was not changed', f.proname; end if;
    execute n;
  end loop;
end $do$;
