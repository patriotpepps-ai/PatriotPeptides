-- 99bb (Dec 29 2026, Jeff): close out a finished group order. A date, not a new status, so partners' pages, tracking and PepKeep
-- keep working from "submitted" and nobody is told. Empty = still active. Only the owner can set it (existing policy).
alter table public.ppu_group_orders add column if not exists closed_at timestamptz;
