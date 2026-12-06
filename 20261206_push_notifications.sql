-- Agenda Smart: inscrições de Web Push e acesso protegido às chaves VAPID.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;

drop policy if exists push_subscriptions_owner_select on public.push_subscriptions;
create policy push_subscriptions_owner_select on public.push_subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists push_subscriptions_owner_insert on public.push_subscriptions;
create policy push_subscriptions_owner_insert on public.push_subscriptions
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists push_subscriptions_owner_update on public.push_subscriptions;
create policy push_subscriptions_owner_update on public.push_subscriptions
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists push_subscriptions_owner_delete on public.push_subscriptions;
create policy push_subscriptions_owner_delete on public.push_subscriptions
  for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.push_subscriptions to authenticated;
create index if not exists lembretes_push_due_idx
  on public.lembretes (disparar_em)
  where status = 'pendente' and canal = 'app';

-- Edge Function calls this RPC using the service_role key.
-- Only service_role may execute it; ordinary users cannot read the VAPID private key.
create or replace function public.push_vapid_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'public_key', (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_public'),
    'private_key', (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_private'),
    'subject', (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_subject')
  );
$$;

revoke all on function public.push_vapid_config() from public, anon, authenticated;
grant execute on function public.push_vapid_config() to service_role;
