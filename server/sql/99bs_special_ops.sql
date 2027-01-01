-- 99bs: tier 5, Special Ops. A standalone tier: they pay for access to their own private supplier and deal with it directly.
-- has_prices = false, so they never get a price sheet, group orders, minimums or shipping charges here.
insert into public.ppu_partner_tiers (id, name, new_name, blurb, has_prices, ship_fee)
  values (5, 'Special Ops', 'Special Ops', 'Special Ops: their own private supplier, no minimums.', false, 0) on conflict (id) do nothing;
alter table public.ppu_wholesale_applications drop constraint if exists ppu_wholesale_applications_wants_tier_check;
alter table public.ppu_wholesale_applications add constraint ppu_wholesale_applications_wants_tier_check check (wants_tier between 1 and 5);
do $$
declare e record; d text; n text;
begin
  for e in select * from (values
    ('public.ppu_wholesale_apply(jsonb)', 'in (''1'', ''2'', ''3'', ''4'')', 'in (''1'', ''2'', ''3'', ''4'', ''5'')'),
    ('public.ppu_wholesale_decide(uuid,boolean,integer)', 'not in (1, 2, 3, 4)', 'not in (1, 2, 3, 4, 5)'),
    ('public.ppu_wholesale_decide(uuid,boolean,integer)', 'to see your code.'' else', 'to see your code.'' when p_tier = 5 then ''Jeff will set you up with your own supplier.'' else'),
    ('public.ppu_gift_allowed(uuid)', 'p.tier in (2, 3, 4)', 'p.tier in (2, 3, 4, 5)'),
    ('public.ppu_review_credit_off(text[])', 'p.tier in (2, 3, 4)', 'p.tier in (2, 3, 4, 5)')
  ) x(f, a, b) loop
    d := pg_get_functiondef(e.f::regprocedure); n := replace(d, e.a, e.b);
    if n = d then raise exception '% did not match: %', e.f, e.a; end if; execute n;
  end loop;
end $$;
