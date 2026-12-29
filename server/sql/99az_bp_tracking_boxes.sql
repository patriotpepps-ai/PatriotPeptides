-- Dec 25 2026: a Business Partner order can hold several tracking numbers (CARRIER:NUMBER lines, like group orders), so the field needs more room.
do $$ declare d text := pg_get_functiondef('public.bp_admin_order(jsonb)'::regprocedure);
  a text := $a$bp.txt(p->>'tracking_number', 'Tracking number', false, 120)$a$;
begin
  if position(a in d) = 0 then raise exception 'bp_admin_order changed, check it first'; end if;
  execute replace(d, a, $b$bp.txt(p->>'tracking_number', 'Tracking number', false, 1000)$b$);
end $$;
