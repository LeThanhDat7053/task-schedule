-- =============================================================================
--  Version   : 003
--  File      : 003_add_sharing_and_collaboration.sql
--  Purpose   : Chia sẻ & cộng tác
--              - task_shares     : chia sẻ 1 task cho người khác (view / edit)
--              - calendar_shares : chia sẻ TOÀN BỘ lịch của mình (view / edit)
--              - RPC share_task_with_email / share_calendar_with_email
--                (tìm user theo email ở phía server, không lộ danh sách user)
--  Run order : 3 / 6  — chạy SAU 002.
--  Depends   : 001 (profiles, tasks).
--  Idempotent: Có.
--  Security  : RLS bật ngay. Policy ở 004. Các RPC là SECURITY DEFINER nhưng
--              tự kiểm tra quyền sở hữu bằng auth.uid().
-- =============================================================================

-- -----------------------------------------------------------------------------
-- task_shares
-- -----------------------------------------------------------------------------
create table if not exists public.task_shares (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.tasks (id) on delete cascade,
  owner_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  shared_with uuid not null references public.profiles (id) on delete cascade,
  permission  text not null default 'view' check (permission in ('view', 'edit')),
  created_at  timestamptz not null default now(),
  constraint task_shares_unique unique (task_id, shared_with),
  constraint task_shares_not_self check (owner_id <> shared_with)
);

create index if not exists task_shares_shared_with_idx on public.task_shares (shared_with);
create index if not exists task_shares_owner_idx       on public.task_shares (owner_id);

alter table public.task_shares enable row level security;

-- -----------------------------------------------------------------------------
-- calendar_shares
-- -----------------------------------------------------------------------------
create table if not exists public.calendar_shares (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  shared_with uuid not null references public.profiles (id) on delete cascade,
  permission  text not null default 'view' check (permission in ('view', 'edit')),
  created_at  timestamptz not null default now(),
  constraint calendar_shares_unique unique (owner_id, shared_with),
  constraint calendar_shares_not_self check (owner_id <> shared_with)
);

create index if not exists calendar_shares_shared_with_idx on public.calendar_shares (shared_with);

alter table public.calendar_shares enable row level security;

-- -----------------------------------------------------------------------------
-- RPC: chia sẻ 1 task theo email
-- -----------------------------------------------------------------------------
create or replace function public.share_task_with_email(
  p_task_id    uuid,
  p_email      text,
  p_permission text default 'view'
)
returns public.task_shares
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target uuid;
  v_row    public.task_shares;
begin
  if auth.uid() is null then
    raise exception 'Bạn cần đăng nhập' using errcode = '28000';
  end if;

  if p_permission not in ('view', 'edit') then
    raise exception 'Quyền không hợp lệ' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.tasks t
    where t.id = p_task_id and t.user_id = auth.uid() and t.deleted_at is null
  ) then
    raise exception 'Chỉ chủ sở hữu mới chia sẻ được task này' using errcode = '42501';
  end if;

  select p.id into v_target
  from public.profiles p
  where lower(p.email) = lower(trim(p_email))
  limit 1;

  if v_target is null then
    raise exception 'Không tìm thấy người dùng với email này' using errcode = 'P0002';
  end if;

  if v_target = auth.uid() then
    raise exception 'Không thể chia sẻ cho chính mình' using errcode = '22023';
  end if;

  insert into public.task_shares (task_id, owner_id, shared_with, permission)
  values (p_task_id, auth.uid(), v_target, p_permission)
  on conflict (task_id, shared_with) do update set permission = excluded.permission
  returning * into v_row;

  -- "chạm" task để thiết bị của người được chia sẻ kéo về ở lần sync tiếp theo
  update public.tasks set updated_at = now() where id = p_task_id;

  return v_row;
end;
$$;

-- -----------------------------------------------------------------------------
-- RPC: chia sẻ toàn bộ lịch theo email
-- -----------------------------------------------------------------------------
create or replace function public.share_calendar_with_email(
  p_email      text,
  p_permission text default 'view'
)
returns public.calendar_shares
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target uuid;
  v_row    public.calendar_shares;
begin
  if auth.uid() is null then
    raise exception 'Bạn cần đăng nhập' using errcode = '28000';
  end if;

  if p_permission not in ('view', 'edit') then
    raise exception 'Quyền không hợp lệ' using errcode = '22023';
  end if;

  select p.id into v_target
  from public.profiles p
  where lower(p.email) = lower(trim(p_email))
  limit 1;

  if v_target is null then
    raise exception 'Không tìm thấy người dùng với email này' using errcode = 'P0002';
  end if;

  if v_target = auth.uid() then
    raise exception 'Không thể chia sẻ cho chính mình' using errcode = '22023';
  end if;

  insert into public.calendar_shares (owner_id, shared_with, permission)
  values (auth.uid(), v_target, p_permission)
  on conflict (owner_id, shared_with) do update set permission = excluded.permission
  returning * into v_row;

  -- chạm toàn bộ task để người được chia sẻ kéo về
  update public.tasks set updated_at = now() where user_id = auth.uid() and deleted_at is null;

  return v_row;
end;
$$;

revoke all on function public.share_task_with_email(uuid, text, text) from public, anon;
revoke all on function public.share_calendar_with_email(text, text)   from public, anon;
grant execute on function public.share_task_with_email(uuid, text, text) to authenticated;
grant execute on function public.share_calendar_with_email(text, text)   to authenticated;
