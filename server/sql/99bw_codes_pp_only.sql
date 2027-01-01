-- Jan 1 2027 (Jeff): product codes are PP100001, not PSTP100001. Only the letters change; the number stays.
-- Left alone: picture file names (the files keep their names), what was already sent to PepKeep, past weekly emails.
alter table public.pst_vendor_catalog_items disable trigger user;
alter table public.product_inventory disable trigger user;
alter table public.product_catalog disable trigger user;
alter table public.incoming_inventory disable trigger user;
alter table public.ppu_tests disable trigger user;
do $$
declare r record; c record;
begin
  -- the two supplier tables follow the product's code from now on
  for c in select conrelid::regclass t, conname, pg_get_constraintdef(oid) d from pg_constraint
           where contype = 'f' and confrelid = 'public.product_inventory'::regclass and pg_get_constraintdef(oid) ~ '^FOREIGN KEY \(product_key\)' and confupdtype <> 'c' loop
    execute format('alter table %s drop constraint %I, add constraint %I %s on update cascade', c.t, c.conname, c.conname, c.d);
  end loop;
  -- old links still find the product
  insert into public.product_key_aliases (old_product_key, new_product_key, display_name, strength, migration_label)
  select product_key, regexp_replace(product_key, '^PSTP(?=\d)', 'PP'), display_name, strength, 'PP codes Jan 1 2027' from public.product_catalog where product_key ~ '^PSTP\d'
  on conflict (old_product_key) do nothing;
  update public.product_inventory set product_key = regexp_replace(product_key, 'PSTP(?=\d)', 'PP') where product_key ~ 'PSTP\d';
  for r in select b.table_name t, k.column_name col, k.data_type d from information_schema.columns k join information_schema.tables b using (table_schema, table_name)
           where b.table_schema = 'public' and b.table_type = 'BASE TABLE' and b.table_name <> 'product_key_aliases'
             and (k.column_name in ('product_key', 'sku', 'wholesale_base_key')
               or (b.table_name, k.column_name) in (('product_catalog','bottle_sig'), ('incoming_inventory','audit_note'), ('pst_inbox','url'), ('ppu_bags','items'), ('pst_gsa_coas','candidates'))) loop
    execute format('update public.%I set %I = regexp_replace(%I::text, ''PSTP(?=\d)'', ''PP'', ''g'')%s where %I::text ~ ''PSTP\d''',
      r.t, r.col, r.col, case r.d when 'jsonb' then '::jsonb' when 'ARRAY' then '::text[]' else '' end, r.col);
  end loop;
end $$;
alter table public.pst_vendor_catalog_items enable trigger user;
alter table public.product_inventory enable trigger user;
alter table public.product_catalog enable trigger user;
alter table public.incoming_inventory enable trigger user;
alter table public.ppu_tests enable trigger user;
do $$ begin execute replace(pg_get_functiondef('public.ppu_lot_on_receive()'::regprocedure), 'PSTP\d+', '(PSTP|PP)\d{5,}'); end $$;
revoke insert, update, delete, truncate on public.product_key_aliases from anon, authenticated;
