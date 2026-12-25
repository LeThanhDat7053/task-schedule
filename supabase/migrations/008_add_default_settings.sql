-- =============================================================================
--  Version   : 008
--  File      : 008_add_default_settings.sql
--  Purpose   : Cài đặt mặc định của người dùng (bảng user_settings)
--              - work_shifts    : giờ làm việc → dùng để nhắc việc không đặt giờ
--              - days_off       : ngày nghỉ hằng tuần (0 = CN … 6 = T7)
--              - notify_message : nhắc dạng tin
--              - notify_alarm   : nhắc dạng báo thức
--              - auto_notify    : tự bật nhắc cho việc mới
--  Run order : 8 / 8  — chạy SAU 007. Sau đó deploy lại Edge Function
--              send-due-notifications (bản mới đọc các cột này).
--  Depends   : 001 (user_settings).
--  Idempotent: Có.
--  Security  : Không đổi RLS / GRANT; cột mới theo quyền sẵn có của bảng.
-- =============================================================================

alter table public.user_settings
  add column if not exists work_shifts    jsonb      not null default '[{"start":"07:30","end":"11:30"},{"start":"13:30","end":"17:30"}]'::jsonb,
  add column if not exists days_off       smallint[] not null default '{0,6}',
  add column if not exists notify_message boolean    not null default true,
  add column if not exists notify_alarm   boolean    not null default false,
  add column if not exists auto_notify    boolean    not null default false;

alter table public.user_settings drop constraint if exists user_settings_work_shifts_chk;
alter table public.user_settings add constraint user_settings_work_shifts_chk
  check (jsonb_typeof(work_shifts) = 'array');

alter table public.user_settings drop constraint if exists user_settings_days_off_chk;
alter table public.user_settings add constraint user_settings_days_off_chk
  check (days_off <@ '{0,1,2,3,4,5,6}'::smallint[]);

-- Báo PostgREST nạp lại schema ngay
notify pgrst, 'reload schema';

-- Kiểm tra: phải ra 5
select count(*) as so_cot_moi
from information_schema.columns
where table_schema = 'public' and table_name = 'user_settings'
  and column_name in ('work_shifts', 'days_off', 'notify_message', 'notify_alarm', 'auto_notify');
