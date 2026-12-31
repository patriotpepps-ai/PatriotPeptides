-- Dec 31 2026 (Jeff): the owner app could change or remove items on a customer's order but not add one
-- ("new row violates row-level security policy for table order_items"). Same check as the other admin policies.
drop policy if exists "Admins can add order items" on public.order_items;
create policy "Admins can add order items" on public.order_items for insert to authenticated
  with check (exists (select 1 from public.admin_users au where au.user_id = (select auth.uid()) and au.is_active));
