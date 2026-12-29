-- 99bc (Dec 29 2026, Jeff): rating an order earns $10 store credit right away, whatever the stars, plus a thank-you email.
-- It replaces the surprise gift for new ratings (gifts already earned are still owed) and the THANKYOU10 code in the review email.
-- Once per order: changing a rating never pays again. Partners, Vendors and Business Partners don't get it (ppu_gift_allowed, 99ay).
create table if not exists public.ppu_review_credits (
  order_id     uuid primary key,
  user_id      uuid not null,
  email        text not null,
  amount_cents bigint not null check (amount_cents > 0),
  emailed_at   timestamptz,
  email_error  text,
  created_at   timestamptz not null default now()
);
alter table public.ppu_review_credits enable row level security;
revoke all on public.ppu_review_credits from anon, authenticated;
grant select on public.ppu_review_credits to authenticated;
drop policy if exists "Owner reads review credits" on public.ppu_review_credits;
create policy "Owner reads review credits" on public.ppu_review_credits for select to authenticated using (public.ppu_is_owner());

create or replace function public.ppu_review_gift_earn() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_email text; v_no text; v_owner uuid;
begin
  if new.user_id is null or new.order_id is null or not public.ppu_gift_allowed(new.user_id)
     or exists (select 1 from public.ppu_review_gifts where order_id = new.order_id) then return new; end if;
  select lower(email) into v_email from auth.users where id = new.user_id;
  if coalesce(v_email, '') = '' then return new; end if;
  insert into public.ppu_review_credits (order_id, user_id, email, amount_cents) values (new.order_id, new.user_id, v_email, 1000) on conflict (order_id) do nothing;
  if not found then return new; end if;
  select order_number into v_no from public.orders where id = new.order_id;
  select user_id into v_owner from public.admin_users where is_active and user_id is not null order by created_at limit 1;
  insert into public.store_credit_transactions (customer_user_id, customer_email, amount_cents, reason, created_by, created_by_email)
    values (new.user_id, v_email, 1000, 'Thank you for rating order ' || coalesce(v_no, new.order_id::text), coalesce(v_owner, new.user_id), 'review credit');
  begin -- a mail problem never blocks the rating or the credit
    perform net.http_post(url := 'https://aoovvhbjugmqevwvekku.supabase.co/functions/v1/ppu-review-thanks',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-roundup-token', (select token from public.ppu_roundup_secret where id = 1)),
      body := jsonb_build_object('action', 'credit', 'order_id', new.order_id), timeout_milliseconds := 20000);
  exception when others then raise warning 'review credit email skipped: %', sqlerrm;
  end;
  return new;
end $$;
revoke all on function public.ppu_review_gift_earn() from public, anon, authenticated;

-- which of these addresses don't get the credit, so the review email never promises it to them
create or replace function public.ppu_review_credit_off(p_emails text[]) returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(e), '{}') from unnest(p_emails) e
  where exists (select 1 from public.ppu_partners p left join auth.users u on u.id = p.user_id where p.status = 'active' and p.tier in (2, 3) and lower(e) in (lower(p.email), lower(u.email)))
     or exists (select 1 from bp.members m left join auth.users u on u.id = m.user_id where m.status = 'approved' and lower(e) in (lower(m.email), lower(u.email)));
$$;
revoke all on function public.ppu_review_credit_off(text[]) from public, anon, authenticated;
grant execute on function public.ppu_review_credit_off(text[]) to service_role;

update public.site_promotions set title = 'Rate your order, get $10 store credit',
  body = 'Tell us how your order went, good or bad. It takes about 20 seconds from the link in your delivery email or your account. Every honest rating earns $10 store credit, ready to use on your next order.', updated_at = now()
where title = 'Rate your order, get a gift on your next one';
