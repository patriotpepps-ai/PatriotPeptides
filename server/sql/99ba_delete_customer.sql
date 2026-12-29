-- Dec 25 2026 (Jeff): "I need to be able to delete customers." Owner app > Customers > open one > Delete customer.
-- Deleting the login would also delete every order it placed (orders.customer_id cascades), so the orders are unhooked first and stay
-- in the sales history with the name and address already on them. Reviews and free-vial records stay the same way.
-- Not allowed: owner logins, anyone in the partner program, Business Partners. Take them off there first. Nobody is emailed.
alter table public.ppu_reviews alter column user_id drop not null;
alter table public.promotion_redemptions alter column customer_id drop not null;

create or replace function public.ppu_delete_customer(p_source text, p_id uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_email text; v_bal bigint; n int := 0;
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.'; end if;
  if p_source = 'manual' then
    delete from public.manual_customers where id = p_id;
    if not found then raise exception 'That customer is already gone.'; end if;
    return jsonb_build_object('orders_kept', 0);
  elsif p_source is distinct from 'online' then raise exception 'Unknown customer type.'; end if;

  select lower(email) into v_email from auth.users where id = p_id for update;
  if not found then raise exception 'That customer is already gone.'; end if;
  if p_id = auth.uid() or exists (select 1 from public.admin_users where user_id = p_id) then raise exception 'That is an owner login, so it can''t be deleted here.'; end if;
  if exists (select 1 from public.ppu_partners where user_id = p_id) then raise exception 'They''re in your partner program. Delete them on the Partners page first.'; end if;
  if exists (select 1 from bp.members where user_id = p_id and status <> 'removed') then raise exception 'They''re a Business Partner. Remove them on the Business Partners page first.'; end if;
  if exists (select 1 from bp.orders where user_id = p_id) then raise exception 'They have Business Partner orders on record, so this login has to stay.'; end if;

  update public.orders set customer_id = null, user_id = null where customer_id = p_id or user_id = p_id;
  get diagnostics n = row_count;
  update public.ppu_reviews set user_id = null where user_id = p_id;
  update public.promotion_redemptions set customer_id = null where customer_id = p_id;

  select coalesce(sum(amount_cents), 0) into v_bal from public.store_credit_transactions where customer_user_id = p_id;
  if v_bal <> 0 and coalesce(v_email, '') <> '' then -- closes out leftover credit, so no reminder goes out
    insert into public.store_credit_transactions (customer_user_id, customer_email, amount_cents, reason, created_by, created_by_email)
    values (p_id, v_email, -v_bal, 'Customer deleted', coalesce(auth.uid(), p_id), lower(coalesce(auth.jwt() ->> 'email', '')));
  end if;
  delete from public.ppu_store_credit_reminders where customer_user_id = p_id;
  update public.ppu_subscriptions set status = 'cancelled', updated_at = now() where user_id = p_id and status <> 'cancelled';
  delete from public.ppu_review_gifts where user_id = p_id and status = 'earned';
  update public.discount_codes set active = false where id in (select discount_id from public.ppu_customer_referrals where user_id = p_id); -- their own referral code stops working
  delete from public.ppu_customer_referrals where user_id = p_id;
  delete from public.pst_promotion_eligible_customers where lower(customer_email) = v_email;

  delete from auth.users where id = p_id; -- profile, addresses, alerts and sign-in go with it
  return jsonb_build_object('orders_kept', n);
end $$;
revoke all on function public.ppu_delete_customer(text, uuid) from public, anon;
grant execute on function public.ppu_delete_customer(text, uuid) to authenticated;
