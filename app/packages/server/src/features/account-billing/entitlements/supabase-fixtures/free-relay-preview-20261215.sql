-- Public contract mirror for the private Supabase schema.
--
-- The live schema and its migrations are private. This file is the checked-in copy the
-- server tests compare against; update it in the same change as the private migration.

update public.plans
set
  relay_bytes = 3000000000,
  relay_requests = 6000,
  remote_monthly_seconds = 3600
where tier = 'free';

create or replace function public.lyre_remote_access_policy()
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'version',3,
    'freeMonthlySeconds',0,
    'freePreviewMonthlySeconds',3600,
    'monthlySeconds',jsonb_build_object('premium',72000,'ai',162000,'business',486000)
  );
$$;

create or replace function public.lyre_remote_access_time(
  p_host_id uuid,
  p_session_id uuid,
  p_action text,
  p_grant_ms integer default 10000,
  p_surface text default null
)
returns jsonb
language plpgsql
as $$
declare
  allowance_ms bigint := 3600000::bigint;
begin
  if p_surface is distinct from 'preview' then
    return jsonb_build_object('allowed',false,'denied','plan');
  end if;
  return jsonb_build_object('allowed',true,'remainingMs',allowance_ms);
end;
$$;
