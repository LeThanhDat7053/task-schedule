-- =============================================================================
--  Version   : 004
--  File      : 004_add_rls_policies.sql
--  Purpose   : Row Level Security chặt chẽ cho TẤT CẢ bảng + Storage
--              - Mỗi user chỉ thấy / sửa dữ liệu của chính mình
--              - Ngoại lệ: task được chia sẻ (task_shares) hoặc lịch được chia sẻ
--                (calendar_shares) → xem; quyền 'edit' → được sửa
--              - Chặn đổi chủ sở hữu (user_id) của task
--  Run order : 4 / 6  — chạy SAU 003.
--  Depends   : 001, 002, 003.
--  Idempotent: Có (DROP POLICY IF EXISTS trước khi CREATE).
--  Note      : Các hàm helper là SECURITY DEFINER để tránh đệ quy RLS
--              (policy tasks ↔ task_shares tham chiếu lẫn nhau).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helper functions
-- -----------------------------------------------------------------------------
create or replace function public.can_view_task(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tasks t
    where t.id = p_task_id
      and (
        t.user_id = auth.uid()
        or exists (select 1 from public.task_shares s
                   where s.task_id = t.id and s.shared_with = auth.uid())
        or exists (select 1 from public.calendar_shares c
                   where c.owner_id = t.user_id and c.shared_with = auth.uid())
      )
  );
$$;

create or replace function public.can_edit_task(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tasks t
    where t.id = p_task_id
      and (
        t.user_id = auth.uid()
        or exists (select 1 from public.task_shares s
                   where s.task_id = t.id and s.shared_with = auth.uid() and s.permission = 'edit')
        or exists (select 1 from public.calendar_shares c
                   where c.owner_id = t.user_id and c.shared_with = auth.uid() and c.permission = 'edit')
      )
  );
$$;

create or replace function public.is_task_owner(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.tasks t where t.id = p_task_id and t.user_id = auth.uid());
$$;

-- Hai user có quan hệ chia sẻ với nhau không? (để xem email/tên của nhau)
create or replace function public.is_share_partner(p_other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.task_shares s
    where (s.owner_id = auth.uid() and s.shared_with = p_other)
       or (s.shared_with = auth.uid() and s.owner_id = p_other)
  ) or exists (
    select 1 from public.calendar_shares c
    where (c.owner_id = auth.uid() and c.shared_with = p_other)
       or (c.shared_with = auth.uid() and c.owner_id = p_other)
  );
$$;

revoke all on function public.can_view_task(uuid)    from public, anon;
revoke all on function public.can_edit_task(uuid)    from public, anon;
revoke all on function public.is_task_owner(uuid)    from public, anon;
revoke all on function public.is_share_partner(uuid) from public, anon;
grant execute on function public.can_view_task(uuid)    to authenticated;
grant execute on function public.can_edit_task(uuid)    to authenticated;
grant execute on function public.is_task_owner(uuid)    to authenticated;
grant execute on function public.is_share_partner(uuid) to authenticated;

-- Không cho phép đổi chủ sở hữu task (kể cả người có quyền edit)
create or replace function public.prevent_task_owner_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id <> old.user_id then
    raise exception 'Không được thay đổi chủ sở hữu task' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tasks_prevent_owner_change on public.tasks;
create trigger trg_tasks_prevent_owner_change
  before update on public.tasks
  for each row execute function public.prevent_task_owner_change();

-- Bảo đảm RLS đang bật (phòng khi bảng được tạo bằng cách khác)
alter table public.profiles        enable row level security;
alter table public.user_settings   enable row level security;
alter table public.categories      enable row level security;
alter table public.tasks           enable row level security;
alter table public.sub_tasks       enable row level security;
alter table public.attachments     enable row level security;
alter table public.task_shares     enable row level security;
alter table public.calendar_shares enable row level security;

-- -----------------------------------------------------------------------------
-- profiles
-- -----------------------------------------------------------------------------
drop policy if exists "profiles_select_self_or_partner" on public.profiles;
create policy "profiles_select_self_or_partner" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.is_share_partner(id));

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self" on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- user_settings
-- -----------------------------------------------------------------------------
drop policy if exists "user_settings_all_self" on public.user_settings;
create policy "user_settings_all_self" on public.user_settings
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- categories
-- -----------------------------------------------------------------------------
drop policy if exists "categories_all_self" on public.categories;
create policy "categories_all_self" on public.categories
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- tasks
-- -----------------------------------------------------------------------------
drop policy if exists "tasks_select" on public.tasks;
create policy "tasks_select" on public.tasks
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.task_shares s
               where s.task_id = tasks.id and s.shared_with = (select auth.uid()))
    or exists (select 1 from public.calendar_shares c
               where c.owner_id = tasks.user_id and c.shared_with = (select auth.uid()))
  );

drop policy if exists "tasks_insert_own" on public.tasks;
create policy "tasks_insert_own" on public.tasks
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "tasks_update_owner_or_editor" on public.tasks;
create policy "tasks_update_owner_or_editor" on public.tasks
  for update to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.task_shares s
               where s.task_id = tasks.id and s.shared_with = (select auth.uid()) and s.permission = 'edit')
    or exists (select 1 from public.calendar_shares c
               where c.owner_id = tasks.user_id and c.shared_with = (select auth.uid()) and c.permission = 'edit')
  )
  with check (
    user_id = (select auth.uid())
    or exists (select 1 from public.task_shares s
               where s.task_id = tasks.id and s.shared_with = (select auth.uid()) and s.permission = 'edit')
    or exists (select 1 from public.calendar_shares c
               where c.owner_id = tasks.user_id and c.shared_with = (select auth.uid()) and c.permission = 'edit')
  );

-- Xoá cứng chỉ dành cho chủ sở hữu (app dùng xoá mềm qua deleted_at)
drop policy if exists "tasks_delete_owner" on public.tasks;
create policy "tasks_delete_owner" on public.tasks
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- sub_tasks
-- -----------------------------------------------------------------------------
drop policy if exists "sub_tasks_select" on public.sub_tasks;
create policy "sub_tasks_select" on public.sub_tasks
  for select to authenticated
  using (public.can_view_task(task_id));

drop policy if exists "sub_tasks_insert" on public.sub_tasks;
create policy "sub_tasks_insert" on public.sub_tasks
  for insert to authenticated
  with check (public.can_edit_task(task_id));

drop policy if exists "sub_tasks_update" on public.sub_tasks;
create policy "sub_tasks_update" on public.sub_tasks
  for update to authenticated
  using (public.can_edit_task(task_id))
  with check (public.can_edit_task(task_id));

drop policy if exists "sub_tasks_delete" on public.sub_tasks;
create policy "sub_tasks_delete" on public.sub_tasks
  for delete to authenticated
  using (public.can_edit_task(task_id));

-- -----------------------------------------------------------------------------
-- attachments
-- -----------------------------------------------------------------------------
drop policy if exists "attachments_select" on public.attachments;
create policy "attachments_select" on public.attachments
  for select to authenticated
  using (public.can_view_task(task_id));

drop policy if exists "attachments_insert" on public.attachments;
create policy "attachments_insert" on public.attachments
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_edit_task(task_id));

drop policy if exists "attachments_delete" on public.attachments;
create policy "attachments_delete" on public.attachments
  for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_task_owner(task_id));

-- -----------------------------------------------------------------------------
-- task_shares
-- -----------------------------------------------------------------------------
drop policy if exists "task_shares_select" on public.task_shares;
create policy "task_shares_select" on public.task_shares
  for select to authenticated
  using (owner_id = (select auth.uid()) or shared_with = (select auth.uid()));

drop policy if exists "task_shares_insert_owner" on public.task_shares;
create policy "task_shares_insert_owner" on public.task_shares
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.is_task_owner(task_id));

drop policy if exists "task_shares_update_owner" on public.task_shares;
create policy "task_shares_update_owner" on public.task_shares
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- Chủ sở hữu thu hồi, hoặc người được chia sẻ tự rời
drop policy if exists "task_shares_delete" on public.task_shares;
create policy "task_shares_delete" on public.task_shares
  for delete to authenticated
  using (owner_id = (select auth.uid()) or shared_with = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- calendar_shares
-- -----------------------------------------------------------------------------
drop policy if exists "calendar_shares_select" on public.calendar_shares;
create policy "calendar_shares_select" on public.calendar_shares
  for select to authenticated
  using (owner_id = (select auth.uid()) or shared_with = (select auth.uid()));

drop policy if exists "calendar_shares_insert_owner" on public.calendar_shares;
create policy "calendar_shares_insert_owner" on public.calendar_shares
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists "calendar_shares_update_owner" on public.calendar_shares;
create policy "calendar_shares_update_owner" on public.calendar_shares
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "calendar_shares_delete" on public.calendar_shares;
create policy "calendar_shares_delete" on public.calendar_shares
  for delete to authenticated
  using (owner_id = (select auth.uid()) or shared_with = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Storage: bucket "attachments"
--   path = {user_id}/{task_id}/{file}
--   - Upload: chỉ vào thư mục của chính mình + có quyền edit task
--   - Xem   : chủ file hoặc người xem được task
--   - Xoá   : chủ file hoặc chủ task
-- -----------------------------------------------------------------------------
create or replace function public.storage_task_id(p_name text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_part text := split_part(p_name, '/', 2);
begin
  if v_part ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return v_part::uuid;
  end if;
  return null;
end;
$$;

drop policy if exists "attachments_storage_insert" on storage.objects;
create policy "attachments_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'attachments'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and public.can_edit_task(public.storage_task_id(name))
  );

drop policy if exists "attachments_storage_select" on storage.objects;
create policy "attachments_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'attachments'
    and (
      split_part(name, '/', 1) = (select auth.uid())::text
      or public.can_view_task(public.storage_task_id(name))
    )
  );

drop policy if exists "attachments_storage_delete" on storage.objects;
create policy "attachments_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'attachments'
    and (
      split_part(name, '/', 1) = (select auth.uid())::text
      or public.is_task_owner(public.storage_task_id(name))
    )
  );
