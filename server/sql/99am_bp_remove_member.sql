-- Dec 23 2026 (Jeff): "I just need to be able to remove them from the list", no email.
-- No orders: the Business Partner entry is deleted (their shop login stays). Has orders: hidden and locked out, so the order history stays.
-- Either way they come off lab tests they joined as a Business Partner. If a deleted person signs up again they wait for approval like anyone new.
alter table bp.members drop constraint if exists members_status_check;
alter table bp.members add constraint members_status_check check (status in ('pending', 'approved', 'paused', 'removed'));

create or replace function public.bp_admin_remove(p_user uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform bp.need_owner();
  if exists (select 1 from bp.orders where user_id = p_user) then
    delete from bp.test_joins where user_id = p_user;
    delete from bp.test_requests where user_id = p_user;
    update bp.members set status = 'removed', updated_at = now() where user_id = p_user;
  else
    delete from bp.members where user_id = p_user;
  end if;
  if not found then raise exception 'Business Partner not found.'; end if;
end $$;
revoke all on function public.bp_admin_remove(uuid) from public, anon;
grant execute on function public.bp_admin_remove(uuid) to authenticated;

do $do$ declare d text := pg_get_functiondef('public.bp_admin()'::regprocedure); n text; begin
  if position('''removed''' in d) = 0 then
    n := replace(d, 'from bp.members m)', 'from bp.members m where m.status <> ''removed'')');
    if n = d then raise exception 'bp_admin text not found'; end if; execute n;
  end if; end $do$;
