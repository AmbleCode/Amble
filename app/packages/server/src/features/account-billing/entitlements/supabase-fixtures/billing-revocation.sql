-- Public contract mirror for the private Supabase schema.
--
-- The live schema and its migrations are private. This file is the checked-in copy the
-- server tests compare against; update it in the same change as the private migration.

-- Historical revocation seed. Later additive migrations override these values.
insert into public.plans values
  ('ai',null,40,5000000000,20000,10000,null,25,100)
on conflict (tier) do update
  set active_clients = excluded.active_clients,
      relay_bytes = excluded.relay_bytes,
      relay_requests = excluded.relay_requests;
