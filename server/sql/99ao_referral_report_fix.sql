-- Dec 23 2026 (Jeff: "The referral page needs work"). The owner report and the owner alert both read orders.customer_name, which doesn't exist
-- (it is shipping_name), so More > Referrals showed an error and the alert + "you earned $10" email never went out. No referral order had come in yet.
-- The report now lists everyone who has a code, and counts the credit that was really paid.
create or replace function public.ppu_owner_referral_report() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.ppu_is_owner() then raise exception 'Owners only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'people', coalesce((select jsonb_agg(jsonb_build_object('code', upper(trim(r.code)), 'user_id', r.user_id, 'since', r.created_at,
        'name', nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), 'email', p.email, 'phone', p.phone,
        'shipping_address', p.shipping_address, 'shipping_city', p.shipping_city, 'shipping_state', p.shipping_state, 'shipping_zip', p.shipping_zip,
        'earned', coalesce((select sum(t.amount_cents) from public.store_credit_transactions t where t.customer_user_id = r.user_id and t.reason like 'Referral reward: order %'), 0) / 100.0)
        order by r.created_at desc)
      from public.ppu_customer_referrals r left join public.customer_profiles p on p.user_id = r.user_id), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'order_number', o.order_number, 'created_at', o.created_at,
        'payment_status', o.payment_status, 'order_status', coalesce(o.order_status, o.status), 'total', o.total, 'code', upper(trim(o.ppu_code)),
        'friend_id', o.customer_id, 'friend', o.shipping_name, 'friend_email', coalesce(nullif(o.customer_email, ''), o.shipping_email), 'friend_phone', o.shipping_phone,
        'address', o.shipping_address_line1, 'city', o.shipping_city, 'state', o.shipping_state, 'zip', o.shipping_zip,
        'credit', coalesce((select sum(t.amount_cents) from public.store_credit_transactions t where t.reason = 'Referral reward: order ' || coalesce(o.order_number, o.id::text)), 0) / 100.0)
        order by o.created_at desc)
      from (select * from public.orders where upper(trim(ppu_code)) like 'REF-%' order by created_at desc limit 500) o), '[]'::jsonb));
end $$;
revoke all on function public.ppu_owner_referral_report() from public, anon;
grant execute on function public.ppu_owner_referral_report() to authenticated;

do $do$ declare d text := pg_get_functiondef('public.ppu_referral_notify_owner(uuid,text)'::regprocedure); begin
  if position('o.customer_name' in d) > 0 then execute replace(d, 'o.customer_name', 'o.shipping_name'); end if; end $do$;
