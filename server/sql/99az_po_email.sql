-- Dec 27 2026 (Jeff): the email printed on purchase orders. Kept in the owner-only settings row; the value is set live, not here.
alter table public.ppu_ship_settings add column if not exists po_email text;
comment on column public.ppu_ship_settings.po_email is 'Email printed on purchase orders. Owner-only table; the value is set live, not in the repo.';
