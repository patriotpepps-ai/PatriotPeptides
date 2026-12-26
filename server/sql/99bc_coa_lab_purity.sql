-- Dec 26 2026 (Jeff): lab reports page shows every report's purity. Uploaded reports now store the lab and purity,
-- and extra_for lets a product have a second report (another lab's) without replacing the one on its product page.
alter table public.coa_records add column if not exists lab text, add column if not exists purity numeric(5,2) check (purity > 0 and purity <= 100), add column if not exists extra_for text;
update public.coa_records r set lab = 'Freedom Diagnostics', purity = v.p, updated_at = now()
from (values ('PP-SMX-10MG', 99.28), ('PP-WLV-20MG', 99.55), ('PP-NAD-1000MG', 99.95), ('PP-TESA-10MG', 99.05), ('PP-BPC-157-10MG', 99.24)) v(k, p) where r.product_key = v.k and r.purity is null;
insert into public.coa_records (peptide_name, strength, lot_number, storage_path, is_published, product_key, lab, purity, extra_for)
select 'PP-3-RT', '30mg', 'RT30-2607-05-C7', 'coa/Screenshot-2026-09-15-at-4.38.49-PM.jpg', true, null, 'Freedom Diagnostics', 99.93, 'PP-3-RT-30MG'
where not exists (select 1 from public.coa_records where extra_for = 'PP-3-RT-30MG');
