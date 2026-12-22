-- Historial de CVs con borrador completo + enlaces para compartir con caducidad y revocación.
-- Aplicar con: npx supabase db push --project-ref pijeknfihtnyaqwwxqrm

alter table public.cv_generations
  add column if not exists draft jsonb,
  add column if not exists oferta_texto text;

-- Los CVs generados desde la web no tienen PDF en Storage (se descargan en el navegador).
alter table public.cv_generations
  alter column storage_path drop not null;

drop policy if exists "cv_generations_insert_own" on public.cv_generations;
create policy "cv_generations_insert_own" on public.cv_generations
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "cv_generations_update_own" on public.cv_generations;
create policy "cv_generations_update_own" on public.cv_generations
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "cv_generations_delete_own" on public.cv_generations;
create policy "cv_generations_delete_own" on public.cv_generations
  for delete to authenticated
  using (auth.uid() = user_id);

create table if not exists public.cv_share_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  generation_id uuid references public.cv_generations(id) on delete set null,
  token text not null unique,
  storage_path text not null,
  file_name text not null,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  last_accessed_at timestamptz
);

create index if not exists cv_share_links_user_created_idx
  on public.cv_share_links (user_id, created_at desc);

create index if not exists cv_share_links_generation_idx
  on public.cv_share_links (generation_id)
  where generation_id is not null;

alter table public.cv_share_links enable row level security;

drop policy if exists "cv_share_links_select_own" on public.cv_share_links;
create policy "cv_share_links_select_own" on public.cv_share_links
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "cv_share_links_insert_own" on public.cv_share_links;
create policy "cv_share_links_insert_own" on public.cv_share_links
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "cv_share_links_update_own" on public.cv_share_links;
create policy "cv_share_links_update_own" on public.cv_share_links
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "cv_share_links_delete_own" on public.cv_share_links;
create policy "cv_share_links_delete_own" on public.cv_share_links
  for delete to authenticated
  using (auth.uid() = user_id);
