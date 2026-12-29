-- Dec 25 2026 (Jeff): review thank-you gifts are for regular customers. Partners, Vendors and Business Partners don't get them
-- (Promoters still do: they pay regular prices). Checked when an order is rated and again when the next order is paid.
create or replace function public.ppu_gift_allowed(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$
  with me as (select p_user id, (select lower(u.email) from auth.users u where u.id = p_user) email)
  select p_user is not null
     and not exists (select 1 from public.ppu_partners p, me where p.status = 'active' and p.tier in (2, 3) and (p.user_id = me.id or lower(p.email) = me.email))
     and not exists (select 1 from bp.members m, me where m.status = 'approved' and (m.user_id = me.id or lower(m.email) = me.email));
$$;
revoke all on function public.ppu_gift_allowed(uuid) from public, anon, authenticated;

-- what the signed-in person's pages ask, so the gift is only promised to people who get it
create or replace function public.ppu_gift_ok() returns boolean language sql stable security definer set search_path = '' as $$ select public.ppu_gift_allowed(auth.uid()); $$;
revoke all on function public.ppu_gift_ok() from public, anon;
grant execute on function public.ppu_gift_ok() to authenticated;

create or replace function public.ppu_review_gift_earn() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is not null and new.order_id is not null and public.ppu_gift_allowed(new.user_id) then
    insert into public.ppu_review_gifts (order_id, user_id) values (new.order_id, new.user_id) on conflict (order_id) do nothing;
  end if;
  return new;
end $$;

do $do$
declare d text; a text := 'or new.customer_id is null then return new; end if;';
begin
  d := pg_get_functiondef('public.ppu_review_gift_give'::regproc);
  if position('ppu_gift_allowed' in d) = 0 then
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'ppu_review_gift_give has changed, check it by hand'; end if;
    execute replace(d, a, a || E'\n  if not public.ppu_gift_allowed(new.customer_id) then return new; end if; -- regular customers only');
  end if;
end $do$;

-- gifts already lined up for them: kept on record as excluded, and the packing note comes off those orders
alter table public.ppu_review_gifts drop constraint if exists ppu_review_gifts_status_check;
alter table public.ppu_review_gifts add constraint ppu_review_gifts_status_check check (status in ('earned', 'given', 'excluded'));
update public.ppu_review_gifts set status = 'excluded' where packed_at is null and status <> 'excluded' and not public.ppu_gift_allowed(user_id);
update public.orders o set admin_notes = nullif(btrim(replace(o.admin_notes, '🎁 REVIEW THANK-YOU: add a surprise free gift to this order.', '')), '')
  from public.ppu_review_gifts g where g.status = 'excluded' and g.given_order_id = o.id and o.admin_notes like '%REVIEW THANK-YOU: add a surprise free gift%';
