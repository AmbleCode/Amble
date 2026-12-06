-- Public contract mirror for the private Supabase schema.
--
-- The live schema and its migrations are private. This file is the checked-in copy the
-- server tests compare against; update it in the same change as the private migration.

-- The 2026-10-06 migration lowered only Free's relay bytes.
update public.plans set relay_bytes=10000000000 where tier='free';
