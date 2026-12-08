begin;
alter table public.player_pets add column if not exists seed uuid;
-- Preserve the legacy appearance derived from the account UUID.
update public.player_pets set seed=owner where seed is null;
alter table public.player_pets alter column seed set default gen_random_uuid();
alter table public.player_pets alter column seed set not null;
commit;
