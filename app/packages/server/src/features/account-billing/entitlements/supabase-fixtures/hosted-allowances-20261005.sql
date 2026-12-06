-- Public contract mirror for the private Supabase schema.
--
-- The live schema and its migrations are private. This file is the checked-in copy the
-- server tests compare against; update it in the same change as the private migration.

-- The 2026-10-05 migration owns `business` and keeps the historical relay bytes block.
update public.plans set relay_bytes = case tier
    when 'business' then 1000000000000
    else relay_bytes
  end;

update public.plans set relay_requests = case tier
    when 'free' then 20000
    when 'business' then 1000000
    else relay_requests
  end;
