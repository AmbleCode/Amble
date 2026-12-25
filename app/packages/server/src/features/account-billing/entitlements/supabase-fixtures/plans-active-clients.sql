-- Public contract mirror for the private Supabase schema.
--
-- The live schema and its migrations are private. This file is the checked-in copy the
-- server tests compare against; update it in the same change as the private migration.

create or replace function public.amble_pooled_active_clients(p_tier text)
returns integer
language sql
as $$
  select case p_tier
    when 'premium' then 25
    when 'business' then 40
    when 'ai' then 40
    else 10
  end;
$$;

-- Additive: the lease still returns the deprecated split fields for older clients.
create or replace function public.amble_client_limits(p public.plans)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'activeClients',p.active_clients,
    'localClients',p.local_clients,
    'remoteClients',p.remote_clients
  );
$$;
