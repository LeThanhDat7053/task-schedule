-- =============================================================================
--  Version   : 006
--  File      : 006_enable_realtime.sql
--  Purpose   : Bật Supabase Realtime cho các bảng cần đồng bộ đa thiết bị.
--              Client lắng nghe thay đổi → tự kéo dữ liệu mới (pull sync).
--              Realtime vẫn tôn trọng RLS: user chỉ nhận sự kiện của dòng họ được xem.
--  Run order : 6 / 6  — chạy CUỐI CÙNG.
--  Depends   : 001, 002, 003.
--  Idempotent: Có (chỉ thêm bảng chưa có trong publication).
-- =============================================================================

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  foreach t in array array['tasks', 'sub_tasks', 'categories', 'attachments', 'task_shares', 'calendar_shares']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;
