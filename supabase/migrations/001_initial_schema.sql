-- =============================================================================
--  Version   : 001
--  File      : 001_initial_schema.sql
--  Purpose   : Schema nền tảng
--              - profiles        (hồ sơ người dùng, 1-1 với auth.users)
--              - user_settings   (cài đặt thông báo, theme, timezone)
--              - categories      (danh mục / nhóm việc)
--              - tasks           (task / event, có lặp lại, nhắc việc, tags)
--              - trigger updated_at + version (phục vụ đồng bộ & giải quyết xung đột)
--              - trigger tự tạo profile + settings khi user đăng ký
--  Run order : 1 / 6  — chạy ĐẦU TIÊN.
--  Depends   : không phụ thuộc file nào.
--  Idempotent: Có. Chạy lại nhiều lần an toàn (IF NOT EXISTS / OR REPLACE).
--  Security  : RLS được BẬT ngay ở đây (mặc định chặn tất cả).
--              Policy chi tiết nằm ở 004_add_rls_policies.sql.
--  How to run: Supabase Dashboard → SQL Editor → New query → dán toàn bộ → Run.
-- =============================================================================

create extension if not exists pgcrypto;  -- gen_random_uuid()
create extension if not exists pg_trgm;   -- tìm kiếm mờ theo tiêu đề

-- -----------------------------------------------------------------------------
-- Hàm dùng chung: tự cập nhật cột updated_at
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- profiles
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text,
  display_name text check (display_name is null or char_length(display_name) <= 80),
  avatar_url   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists profiles_email_idx on public.profiles (lower(email));

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

-- -----------------------------------------------------------------------------
-- user_settings
-- -----------------------------------------------------------------------------
create table if not exists public.user_settings (
  user_id               uuid primary key references auth.users (id) on delete cascade,
  notifications_enabled boolean  not null default true,
  default_notify_before integer  not null default 15 check (default_notify_before between 0 and 10080),
  vibration_pattern     integer[] not null default '{200,100,200}',
  notification_sound    text     not null default 'default',
  theme                 text     not null default 'system' check (theme in ('light', 'dark', 'system')),
  week_starts_on        smallint not null default 1 check (week_starts_on between 0 and 6),
  timezone              text     not null default 'Asia/Ho_Chi_Minh',
  updated_at            timestamptz not null default now()
);

drop trigger if exists trg_user_settings_updated_at on public.user_settings;
create trigger trg_user_settings_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();

alter table public.user_settings enable row level security;

-- -----------------------------------------------------------------------------
-- categories
-- -----------------------------------------------------------------------------
create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 50),
  color      text not null default '#6366f1' check (color ~ '^#[0-9a-fA-F]{6}$'),
  icon       text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists categories_user_idx    on public.categories (user_id);
create index if not exists categories_updated_idx on public.categories (user_id, updated_at);

drop trigger if exists trg_categories_updated_at on public.categories;
create trigger trg_categories_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

alter table public.categories enable row level security;

-- -----------------------------------------------------------------------------
-- tasks
--   recurrence_rule (jsonb) ví dụ:
--     {"freq":"daily","interval":1}
--     {"freq":"weekly","interval":1,"byWeekday":[1,3,5]}   -- thứ 2, 4, 6 (0 = CN)
--     {"freq":"monthly","interval":1,"until":"2027-06-30"}
--   completed_dates: các ngày (theo giờ địa phương) mà 1 lần lặp đã hoàn thành.
--   version: tăng mỗi lần UPDATE → client dùng để phát hiện xung đột (optimistic lock).
--   deleted_at: xoá mềm để các thiết bị khác nhận được thay đổi khi đồng bộ.
-- -----------------------------------------------------------------------------
create table if not exists public.tasks (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id     uuid references public.categories (id) on delete set null,
  title           text not null check (char_length(title) between 1 and 300),
  description     text check (description is null or char_length(description) <= 10000),
  start_time      timestamptz,
  end_time        timestamptz,
  all_day         boolean not null default false,
  priority        text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  status          text not null default 'todo'   check (status in ('todo', 'in_progress', 'done')),
  completed_at    timestamptz,
  is_recurring    boolean not null default false,
  recurrence_rule jsonb,
  completed_dates date[] not null default '{}',
  notify_enabled  boolean not null default false,
  notify_before   integer not null default 15 check (notify_before between 0 and 10080),
  tags            text[]  not null default '{}',
  sort_order      double precision not null default 0,
  version         integer not null default 1,
  is_synced       boolean not null default true,
  deleted_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint tasks_time_range_chk
    check (end_time is null or start_time is null or end_time >= start_time),
  constraint tasks_recurrence_chk
    check (not is_recurring or recurrence_rule is not null),
  constraint tasks_recurrence_freq_chk
    check (recurrence_rule is null or recurrence_rule ->> 'freq' in ('daily', 'weekly', 'monthly'))
);

create index if not exists tasks_user_start_idx   on public.tasks (user_id, start_time) where deleted_at is null;
create index if not exists tasks_user_updated_idx on public.tasks (user_id, updated_at);
create index if not exists tasks_updated_idx      on public.tasks (updated_at);
create index if not exists tasks_category_idx     on public.tasks (category_id);
create index if not exists tasks_tags_gin_idx     on public.tasks using gin (tags);
create index if not exists tasks_title_trgm_idx   on public.tasks using gin (title gin_trgm_ops);
create index if not exists tasks_notify_idx       on public.tasks (start_time)
  where notify_enabled and deleted_at is null;

-- Trigger: updated_at = now(), version + 1, tự set completed_at theo status
create or replace function public.tasks_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.is_synced  := true;
  if tg_op = 'UPDATE' then
    new.version := old.version + 1;
    new.created_at := old.created_at;
  else
    new.version := 1;
  end if;

  if new.status = 'done' and new.completed_at is null then
    new.completed_at := now();
  elsif new.status <> 'done' then
    new.completed_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tasks_before_write on public.tasks;
create trigger trg_tasks_before_write
  before insert or update on public.tasks
  for each row execute function public.tasks_before_write();

alter table public.tasks enable row level security;

-- -----------------------------------------------------------------------------
-- Tự tạo profile + user_settings khi có user mới đăng ký (email hoặc Google)
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill cho user đã tồn tại trước khi chạy file này
insert into public.profiles (id, email, display_name)
select u.id, u.email, split_part(u.email, '@', 1)
from auth.users u
on conflict (id) do nothing;

insert into public.user_settings (user_id)
select u.id from auth.users u
on conflict (user_id) do nothing;
