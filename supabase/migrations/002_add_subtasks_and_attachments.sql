-- =============================================================================
--  Version   : 002
--  File      : 002_add_subtasks_and_attachments.sql
--  Purpose   : - sub_tasks   : checklist bên trong 1 task
--              - attachments : metadata file/ảnh đính kèm (file thật nằm ở Storage)
--              - Storage bucket "attachments" (private, tối đa 10 MB/file)
--  Run order : 2 / 6  — chạy SAU 001_initial_schema.sql.
--  Depends   : 001 (bảng public.tasks, hàm public.set_updated_at).
--  Idempotent: Có.
--  Security  : RLS bật ngay (chặn tất cả). Policy (kể cả storage) ở 004.
--  Storage path quy ước: {user_id}/{task_id}/{uuid}-{tên-file}
-- =============================================================================

-- -----------------------------------------------------------------------------
-- sub_tasks
-- -----------------------------------------------------------------------------
create table if not exists public.sub_tasks (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid not null references public.tasks (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 300),
  is_done    boolean not null default false,
  sort_order double precision not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists sub_tasks_task_idx    on public.sub_tasks (task_id);
create index if not exists sub_tasks_updated_idx on public.sub_tasks (updated_at);

drop trigger if exists trg_sub_tasks_updated_at on public.sub_tasks;
create trigger trg_sub_tasks_updated_at
  before insert or update on public.sub_tasks
  for each row execute function public.set_updated_at();

alter table public.sub_tasks enable row level security;

-- -----------------------------------------------------------------------------
-- attachments
-- -----------------------------------------------------------------------------
create table if not exists public.attachments (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid not null references public.tasks (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  file_path  text not null unique,
  file_name  text not null check (char_length(file_name) between 1 and 255),
  mime_type  text,
  size_bytes bigint check (size_bytes is null or size_bytes between 0 and 10485760),
  created_at timestamptz not null default now()
);

create index if not exists attachments_task_idx on public.attachments (task_id);

alter table public.attachments enable row level security;

-- -----------------------------------------------------------------------------
-- Storage bucket (private). Policies trên storage.objects nằm ở 004.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'attachments',
  'attachments',
  false,
  10485760, -- 10 MB
  array[
    'image/*',
    'application/pdf',
    'text/plain',
    'text/csv',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'audio/*'
  ]
)
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
