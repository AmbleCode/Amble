-- Public contract mirror for the private Supabase schema.
--
-- The live schema and its migrations are private. This file is the checked-in copy the
-- server tests compare against; update it in the same change as the private migration.

create or replace function public.amble_managed_voice_admit(p_samples integer)
returns jsonb
language plpgsql
as $$
begin
  if p_samples < 0 or p_samples > 240000
    or samples between 0 and 7200000
  then
    return jsonb_build_object('allowed',false);
  end if;
  if exists (
    select 1 from public.subscriptions s
    where l.tier in ('premium','ai','business')
  ) then
    update public.voice_state
      set paid_samples=paid_samples+p_samples
      where id = 1
        and used+p_samples>(state->>'dailyLimitMs')::integer*24;
    return jsonb_build_object('allowed',true);
  end if;
  return jsonb_build_object('allowed',false);
end;
$$;

-- Historical SQL: the 300 s Free ceiling that the Free = 0 decision supersedes.
-- The admission path still floors a submitted sample at 240,000.
select case when p_tier = 'free' then 7200000 else 7200000 end;
select p_samples:=greatest(p_samples,240000);
