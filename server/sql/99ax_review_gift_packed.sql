-- Dec 25 2026 (Jeff): a review thank-you gift is only finished once the owner taps "Gift added" on the order.
-- ppu_review_gifts.status 'given' = put on a paid order (trigger ppu_review_gift_give); packed_at = the gift is really in the box.
alter table public.ppu_review_gifts add column if not exists packed_at timestamptz;

create or replace function public.ppu_review_gift_packed(p_order uuid, p_done boolean default true) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.' using errcode = 'P0001'; end if;
  update public.ppu_review_gifts set packed_at = case when p_done then now() end where given_order_id = p_order and status = 'given';
  if not found then raise exception 'There is no gift on that order.' using errcode = 'P0001'; end if;
  return p_done;
end $$;
revoke all on function public.ppu_review_gift_packed(uuid, boolean) from public, anon;
grant execute on function public.ppu_review_gift_packed(uuid, boolean) to authenticated;

-- a cancelled or refunded order gives the gift back, unless it was already in the box
create or replace function public.ppu_review_gift_back() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if lower(coalesce(new.status, '')) in ('cancelled', 'canceled', 'rejected', 'refunded') or lower(coalesce(new.order_status, '')) in ('cancelled', 'canceled', 'rejected', 'refunded')
     or lower(coalesce(new.payment_status, '')) = 'refunded' then
    begin
      update public.ppu_review_gifts set status = 'earned', given_order_id = null, given_at = null where given_order_id = new.id and status = 'given' and packed_at is null;
    exception when others then raise warning 'ppu_review_gift_back skipped: %', sqlerrm; -- never block the order
    end;
  end if;
  return new;
end $$;
revoke all on function public.ppu_review_gift_back() from public, anon, authenticated;
drop trigger if exists ppu_review_gift_back on public.orders;
create trigger ppu_review_gift_back after update of status, order_status, payment_status on public.orders for each row execute function public.ppu_review_gift_back();
