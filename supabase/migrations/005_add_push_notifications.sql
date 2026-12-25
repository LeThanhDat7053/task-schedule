-- =============================================================================
--  Version   : 005
--  File      : 005_add_push_notifications.sql
--  Purpose   : Web Push khi app ĐÓNG
--              - push_subscriptions : endpoint push của từng thiết bị
--              - notification_log   : chống gửi trùng 1 lần nhắc
--              - pg_cron + pg_net   : mỗi phút gọi Edge Function
--                "send-due-notifications" để gửi push cho task sắp đến giờ
--  Run order : 5 / 6  — chạy SAU 004.
--  Depends   : 001 (tasks), Edge Function đã deploy (xem README mục 4).
--  Idempotent: Có.
--
--  ⚠️  TRƯỚC KHI CHẠY, thay 2 giá trị ở PHẦN C bên dưới:
--      YOUR_PROJECT_REF  → mã project (vd: abcdxyzqwerty)
--      YOUR_CRON_SECRET  → chuỗi bí mật, PHẢI trùng secret CRON_SECRET
--                          của Edge Function
--      Nếu chưa có, cứ chạy phần A + B trước; phần C có thể chạy lại sau.
-- =============================================================================

-- ============================ PHẦN A: Bảng ==================================
create table if not exists public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint     text not null unique,
  p256dh       text not null,
  auth         text not null,
  user_agent   text,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

create table if not exists public.notification_log (
  id            uuid primary key default gen_random_uuid(),
  task_id       uuid not null references public.tasks (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  occurrence_at timestamptz not null,
  sent_at       timestamptz not null default now(),
  constraint notification_log_unique unique (task_id, occurrence_at)
);

create index if not exists notification_log_sent_idx on public.notification_log (sent_at);

-- ============================ PHẦN B: RLS ===================================
alter table public.push_subscriptions enable row level security;
alter table public.notification_log   enable row level security;

drop policy if exists "push_subscriptions_all_self" on public.push_subscriptions;
create policy "push_subscriptions_all_self" on public.push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- notification_log chỉ do Edge Function (service_role, bỏ qua RLS) ghi.
-- User chỉ được đọc log của chính mình.
drop policy if exists "notification_log_select_self" on public.notification_log;
create policy "notification_log_select_self" on public.notification_log
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Dọn log cũ hơn 7 ngày
create or replace function public.cleanup_notification_log()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.notification_log where sent_at < now() - interval '7 days';
$$;
revoke all on function public.cleanup_notification_log() from public, anon, authenticated;

-- ======================= PHẦN C: Lịch chạy (pg_cron) =========================
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'send-due-notifications') then
    perform cron.unschedule('send-due-notifications');
  end if;
  if exists (select 1 from cron.job where jobname = 'cleanup-notification-log') then
    perform cron.unschedule('cleanup-notification-log');
  end if;
end;
$$;

-- Mỗi phút: gọi Edge Function gửi push
select cron.schedule(
  'send-due-notifications',
  '* * * * *',
  $cron$
  select net.http_post(
    url     := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/send-due-notifications',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer YOUR_CRON_SECRET'
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 25000
  );
  $cron$
);

-- 3h sáng mỗi ngày: dọn log
select cron.schedule(
  'cleanup-notification-log',
  '0 3 * * *',
  $cron$ select public.cleanup_notification_log(); $cron$
);
