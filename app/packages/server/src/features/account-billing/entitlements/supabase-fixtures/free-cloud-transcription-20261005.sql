-- Public contract mirror for the private Supabase schema.
--
-- The live schema and its migrations are private. This file is the checked-in copy the
-- server tests compare against; update it in the same change as the private migration.

-- Free cloud transcription admission keeps the historical 300 s ceiling.
create or replace function public.amble_free_transcription_samples()
returns integer
language sql
as $$
  select case when p_tier = 'free' then 7200000 end;
$$;

update public.voice_state
  set used = used + p_samples
  where used+p_samples>(state->>'dailyLimitMs')::integer*24;

-- Free keeps the historical 300 s ceiling in this migration.
select case when p_tier = 'free' then 7200000 else 7200000 end;
