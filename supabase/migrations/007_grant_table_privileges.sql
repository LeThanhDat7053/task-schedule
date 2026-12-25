-- =============================================================================
--  Version   : 007
--  File      : 007_grant_table_privileges.sql
--  Purpose   : Cấp quyền bảng (GRANT) cho role của Supabase API.
--              Project Supabase mới không tự cấp quyền cho bảng trong schema
--              public → lỗi "permission denied for table ..." dù RLS đã đúng.
--  Run order : 7 / 7  — chạy SAU 006.
--  Depends   : 001 → 005.
--  Idempotent: Có.
--  Security  : Chỉ cấp cho authenticated (đã đăng nhập) và service_role (Edge
--              Function). KHÔNG cấp cho anon. RLS ở 004/005 vẫn quyết định
--              mỗi user thấy / sửa được dòng nào.
-- =============================================================================

grant usage on schema public to authenticated, service_role;

-- Người dùng đã đăng nhập
grant select, insert, update on public.profiles to authenticated;

grant select, insert, update, delete on
  public.user_settings,
  public.categories,
  public.tasks,
  public.sub_tasks,
  public.task_shares,
  public.calendar_shares,
  public.push_subscriptions
to authenticated;

grant select, insert, delete on public.attachments to authenticated;
grant select on public.notification_log to authenticated;

-- Edge Function
grant select, insert, update, delete on
  public.profiles,
  public.user_settings,
  public.categories,
  public.tasks,
  public.sub_tasks,
  public.attachments,
  public.task_shares,
  public.calendar_shares,
  public.push_subscriptions,
  public.notification_log
to service_role;

-- Báo PostgREST nạp lại schema ngay
notify pgrst, 'reload schema';

-- Kiểm tra: cả 3 cột phải là true
select
  has_table_privilege('authenticated', 'public.tasks', 'select') as doc_duoc,
  has_table_privilege('authenticated', 'public.tasks', 'insert') as them_duoc,
  has_table_privilege('authenticated', 'public.tasks', 'update') as sua_duoc;
