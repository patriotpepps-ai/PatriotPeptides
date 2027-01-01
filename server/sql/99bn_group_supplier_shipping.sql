-- Group orders: what each supplier charges for shipping, typed in by the owner after the supplier replies.
-- { "supplier name in lowercase": amount }. Owner only: partner pages read named columns and never this one.
alter table public.ppu_group_orders add column if not exists supplier_shipping jsonb not null default '{}'::jsonb;
comment on column public.ppu_group_orders.supplier_shipping is 'Owner only: shipping charged by each supplier, keyed by lowercase supplier name';
