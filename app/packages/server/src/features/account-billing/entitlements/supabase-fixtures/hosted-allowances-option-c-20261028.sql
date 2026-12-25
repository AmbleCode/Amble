-- Public contract mirror for the private Supabase schema.
--
-- The live schema and its migrations are private. This file is the checked-in copy the
-- server tests compare against; update it in the same change as the private migration.

-- Voice ceilings per paid tier, in 24 kHz samples.
create or replace function public.amble_paid_voice_ceiling(p_tier text)
returns integer
language sql
as $$
  select case p_tier
    when 'premium' then 21600000
    when 'ai' then 86400000
    when 'business' then 432000000
    else 0
  end;
$$;

-- Relay byte allowance. Pro and Amble AI were lowered by this option C migration.
create or replace function public.amble_relay_bytes(p_tier text)
returns bigint
language sql
as $$
  select relay_bytes = case tier
    when 'premium' then 50000000000
    when 'ai' then 250000000000
    when 'business' then 1000000000000
    else 0
  end;
$$;

-- Relay request allowance.
create or replace function public.amble_relay_requests(p_tier text)
returns bigint
language sql
as $$
  select relay_requests = case tier
    when 'premium' then 25000
    when 'ai' then 75000
    when 'business' then 1000000
    else 0
  end;
$$;

update public.plans set relay_bytes = case tier
    when 'premium' then 50000000000
    when 'ai' then 250000000000
    when 'business' then 1000000000000
    else 0
  end
  where tier in ('premium','ai');

-- TURN ceilings: amble_turn_allowance (gateway admission) and amble_account_usage (report).
create or replace function public.amble_turn_allowance(p_tier text)
returns bigint
language sql
as $$
  select case p_tier
    when 'premium' then 5000000000
    when 'ai' then 25000000000
    when 'business' then 150000000000
    else 0 end;
$$;

create or replace function public.amble_account_turn_bytes(p_tier text)
returns bigint
language sql
as $$
  select case p_tier
    when 'premium' then 5000000000::bigint
    when 'ai' then 25000000000::bigint
    when 'business' then 150000000000::bigint
    else 0 end;
$$;
