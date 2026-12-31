-- Dec 31 2026: saved copies of the price lists are for the database owner only.
alter table public.ppu_price_backup_20261229 enable row level security;
alter table public.ppu_price_backup_20261229b enable row level security;
revoke all on public.ppu_price_backup_20261229, public.ppu_price_backup_20261229b from anon, authenticated;
