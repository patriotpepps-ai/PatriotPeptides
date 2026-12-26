-- Dec 26 2026 (Jeff): Gold Standard's shared test pools in the owner app. One row per pool he's in, saved or hid.
-- Private like the other pst_gsa tables: only the pst-gsa server function (service role) reads or writes it, after checking admin_users.
create table if not exists public.pst_gsa_pools (
  code       text primary key,                    -- GSA-POOL-7K2Q
  pool       jsonb not null default '{}',         -- the pool as Gold Standard last described it, so it still shows after it closes
  payments   jsonb not null default '[]',         -- [{ id, who, cents, method, on }]
  joined     boolean not null default false,
  hidden     boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.pst_gsa_pools enable row level security;
revoke all on public.pst_gsa_pools from anon, authenticated;
