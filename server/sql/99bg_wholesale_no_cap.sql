-- Dec 31 2026 (Jeff): no limit on how many wholesale kits are for sale. The owner app dropped the 4-kit limit on Dec 17,
-- but this trigger still blocked the fifth kit.
drop trigger if exists ppu_wholesale_cap on public.product_catalog;
drop function if exists public.ppu_wholesale_cap();
