-- =============================================================================
--  Version   : 009
--  File      : 009_add_quick_presets.sql
--  Purpose   : Danh sách bấm nhanh của người dùng (bảng user_settings)
--              - places      : cơ sở / nơi làm, lưu vào việc dưới dạng tag
--              - quick_tasks : tên việc mẫu
--  Run order : 9 / 9  — chạy SAU 008. Sau đó deploy lại Edge Function
--              send-due-notifications để thông báo ghi kèm cơ sở.
--  Depends   : 001 (user_settings).
--  Idempotent: Có.
--  Security  : Không đổi RLS / GRANT; cột mới theo quyền sẵn có của bảng.
-- =============================================================================

alter table public.user_settings
  add column if not exists places      text[] not null default array['CS1', 'CS2', 'CS3'],
  add column if not exists quick_tasks text[] not null default array['Sự kiện', 'Kiểm tra cơ sở vật chất', 'Sửa chữa', 'Bảo trì thiết bị', 'Nhận hàng', 'Họp'];

-- Báo PostgREST nạp lại schema ngay
notify pgrst, 'reload schema';

-- Kiểm tra: phải ra 2
select count(*) as so_cot_moi
from information_schema.columns
where table_schema = 'public' and table_name = 'user_settings'
  and column_name in ('places', 'quick_tasks');
