-- Public contract mirror for the private Supabase schema.
--
-- The live schema and its migrations are private (they are deployed to the hosted
-- service, not shipped in this repository). This file is the checked-in copy the server
-- tests compare against. It must be updated in the same change whenever the private
-- migration changes, or the tier table and the deployed plan rows drift silently.

create or replace function public.amble_free_plan_local_only()
returns jsonb
language plpgsql
as $$
begin
  return jsonb_build_object(
    'freeMonthlySeconds',0,
    'denied','plan'
  );
end;
$$;

-- Host count is not a plan limit: every tier may attach as many computers as it runs.
update public.plans set hosts = 1000000;
