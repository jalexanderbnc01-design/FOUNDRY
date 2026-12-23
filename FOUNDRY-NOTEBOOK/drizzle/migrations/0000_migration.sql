
create table public.pages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  parent_id uuid references public.pages(id) on delete cascade,
  title text not null default '',
  icon text not null default '📄',
  position double precision not null default 0,
  kind text not null default 'doc',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.pages to authenticated;
grant all on public.pages to service_role;
alter table public.pages enable row level security;
create policy "own pages" on public.pages for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.blocks (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.pages(id) on delete cascade,
  type text not null default 'text',
  content jsonb not null default '{}'::jsonb,
  position double precision not null default 0,
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.blocks to authenticated;
grant all on public.blocks to service_role;
alter table public.blocks enable row level security;
create policy "own blocks" on public.blocks for all to authenticated
  using (exists (select 1 from public.pages p where p.id = page_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.pages p where p.id = page_id and p.user_id = auth.uid()));

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  company text not null default '',
  role text not null default '',
  url text,
  status text not null default 'saved' check (status in ('saved','applied','interviewing','offer','rejected','withdrawn')),
  applied_at date,
  next_action text,
  next_action_date date,
  match_score int,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.applications to authenticated;
grant all on public.applications to service_role;
alter table public.applications enable row level security;
create policy "own apps" on public.applications for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.application_events (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  type text not null,
  note text,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.application_events to authenticated;
grant all on public.application_events to service_role;
alter table public.application_events enable row level security;
create policy "own events" on public.application_events for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.drive_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  drive_file_id text not null,
  name text not null default '',
  kind text not null default 'other' check (kind in ('resume','portfolio','cover_letter','other')),
  extracted_text text,
  updated_at timestamptz not null default now(),
  unique (user_id, drive_file_id)
);
grant select, insert, update, delete on public.drive_files to authenticated;
grant all on public.drive_files to service_role;
alter table public.drive_files enable row level security;
create policy "own files" on public.drive_files for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create index on public.pages(user_id, parent_id, position);
create index on public.blocks(page_id, position);
create index on public.applications(user_id);
create index on public.application_events(user_id, created_at);
