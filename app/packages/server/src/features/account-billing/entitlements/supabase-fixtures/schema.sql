-- Public contract mirror for the private Supabase schema.
--
-- The live schema and its migrations are private. This file is the checked-in copy the
-- server tests compare against; update it in the same change as the private migration.

create table public.plans (
  tier text primary key,
  local_clients integer,
  preview_clients integer,
  active_clients integer,
  relay_bytes bigint,
  relay_requests bigint,
  remote_seconds integer,
  voice_seconds integer,
  turn_bytes bigint,
  paired_devices integer
);

insert into public.plans values
  ('free',10,1,10,10000000000,20000,0,0,1000000,20),
  ('premium',null,25,25,50000000000,1000000,1500,14400,1000000,30),
  ('business',null,40,40,1000000000000,1000000,null,null,1000000,100),
  ('ai',null,40,40,250000000000,75000,10000,null,1000000,100);
