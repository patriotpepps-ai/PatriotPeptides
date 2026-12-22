-- Dec 22 2026 (Jeff): a name next to each PO number, for POs ordered for someone else. Owner app only; never on the PO sent to the supplier. Safe to re-run.
create table if not exists public.ppu_po_names (
  po_number text primary key check (length(po_number) between 1 and 60),
  name text not null check (length(btrim(name)) between 1 and 40),
  updated_at timestamptz not null default now()
);
alter table public.ppu_po_names enable row level security;
revoke all on public.ppu_po_names from public, anon, authenticated;
grant select, insert, update, delete on public.ppu_po_names to authenticated;
drop policy if exists "owners manage po names" on public.ppu_po_names;
create policy "owners manage po names" on public.ppu_po_names for all to authenticated using ((select public.ppu_is_owner())) with check ((select public.ppu_is_owner()));
