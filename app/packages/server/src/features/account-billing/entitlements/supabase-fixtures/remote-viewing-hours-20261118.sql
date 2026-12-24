-- Public contract mirror for the private Supabase schema.
--
-- The live schema and its migrations are private. This file is the checked-in copy the
-- server tests compare against; update it in the same change as the private migration.

create or replace function public.amble_remote_viewing_allowance(p_tier text, p_seats integer)
returns jsonb
language plpgsql
as $$
declare
  allowance_ms bigint;
begin
  allowance_ms := case p_tier
    when 'premium' then 72000000::bigint
    when 'ai' then 162000000::bigint
    when 'pro' then 162000000::bigint
    when 'business' then seat_scaled(486000000::bigint,p_tier)
    else 0
  end;
  return jsonb_build_object(
    'monthlySeconds',jsonb_build_object('premium',72000,'ai',162000,'business',486000),
    'remainingMs',allowance_ms,
    'denied','plan'
  );
end;
$$;
