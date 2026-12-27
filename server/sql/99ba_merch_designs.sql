-- Dec 27 2026: Design studio (owner app, Products, Merch). Saved designs and their pictures are for the owner only.
create table if not exists public.ppu_merch_designs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  item text not null check (char_length(item) <= 40),
  data jsonb not null default '{}'::jsonb,
  thumb text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ppu_merch_designs enable row level security;
drop policy if exists "owner manages merch designs" on public.ppu_merch_designs;
create policy "owner manages merch designs" on public.ppu_merch_designs for all to authenticated using ((select public.ppu_is_owner())) with check ((select public.ppu_is_owner()));
revoke all on public.ppu_merch_designs from anon, authenticated;
grant select, insert, update, delete on public.ppu_merch_designs to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('merch-designs', 'merch-designs', false, 15728640, array['image/png','image/jpeg']) on conflict (id) do nothing;
drop policy if exists "owner uses merch design pictures" on storage.objects;
create policy "owner uses merch design pictures" on storage.objects for all to authenticated using (bucket_id = 'merch-designs' and (select public.ppu_is_owner())) with check (bucket_id = 'merch-designs' and (select public.ppu_is_owner()));
