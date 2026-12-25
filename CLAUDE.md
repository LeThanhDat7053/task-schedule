# CLAUDE.md — Lịch Việc (Task & Schedule PWA)

Ghi chú cho Claude Code để tiếp tục làm việc ở các phiên sau. Người dùng giao tiếp bằng **tiếng Việt** → trả lời bằng tiếng Việt. Toàn bộ text UI cũng là tiếng Việt.

## Trạng thái hiện tại (cập nhật 2026-12-25)
- Toàn bộ code, SQL, Edge Function, icon, README, docs/ROADMAP.md đã viết xong (~87 file).
- Đã cài Node 26, npm 11, git. `npm install`, typecheck và build đều qua; trang đăng nhập đã mở thử được. **Chưa test** với dữ liệu thật (đăng nhập, sync, push).
- `supabase-js` cần Node ≥ 22 → `netlify.toml` dùng `NODE_VERSION = "22"`.
- Repo: `https://github.com/LeThanhDat7053/task-schedule.git` (nhánh `main`). Netlify: người dùng tự kết nối.
- Supabase project ref: `mnqmnbhltucztedferbd`. Các bảng 001→005 đã có trên server; 007 cần người dùng chạy. Chưa rõ Edge Function đã deploy chưa.
- File chỉ có ở máy (đã gitignore, không commit): `.env.local` (biến client), `.env.supabase.local` (secrets của Edge Function), `supabase/setup-all.local.sql` (gộp 001→009, đã điền project ref + CRON_SECRET).
- Yêu cầu gốc của người dùng: xem `docs/ROADMAP.md` (phân tích + thứ tự ưu tiên + cấu trúc thư mục).

## Stack
Vite 6, React 19, TypeScript ~5.8 (strict), Tailwind v4 (`@tailwindcss/vite`, biến CSS kiểu shadcn trong `src/index.css`), component kiểu shadcn viết tay (`src/components/ui`), lucide-react, sonner, TanStack Query, Zustand (persist), Dexie (IndexedDB), Supabase (Auth/DB/Realtime/Storage), vite-plugin-pwa (`injectManifest`, SW tự viết ở `src/sw.ts`), dnd-kit, date-fns 4. Alias `@` → `src`.

## Kiến trúc chính
- **Offline-first**: UI chỉ đọc Dexie qua `useLiveQuery` (`src/hooks/useTasks.ts`). Mọi ghi qua `src/services/taskRepo.ts` → ghi Dexie + thêm vào bảng `outbox` (key `${table}:${rowId}`, giữ `baseVersion` của lần sửa đầu).
- **Sync** (`src/services/sync.ts`): push outbox trước rồi pull theo `updated_at > lastPulled:<table>` (phân trang 1000), bỏ qua row còn trong outbox. Xung đột: optimistic lock `UPDATE … WHERE version = baseVersion`; thua thì last-write-wins theo `updated_at` + toast. Xoá mềm (`deleted_at`). `version = 0` ở local = chưa từng sync. Trigger sync: khởi động, online, visibilitychange, debounce sau ghi, Realtime, interval 60s, SW `sync` → `SYNC_REQUEST`, pull-to-refresh.
- **Lặp lại**: `recurrence_rule` JSON `{freq, interval, byWeekday (0=CN), until}`, mở rộng ở client (`src/lib/recurrence.ts`), hoàn thành từng lần lưu ở `completed_dates[]`. Edge Function dùng cùng logic.
- **Thông báo**: khi app mở → `setTimeout` (cửa sổ 24h) + `registration.showNotification` + âm thanh WebAudio/rung (`src/services/notifications.ts`, `src/lib/feedback.ts`). Khi app đóng → pg_cron mỗi phút → pg_net → Edge Function `supabase/functions/send-due-notifications` (web-push, VAPID, `CRON_SECRET`), chống trùng bằng unique ở `notification_log`. Cả hai dùng tag `${taskId}:${occurrenceStartISO}`.
- **Việc không đặt giờ** (`all_day`): giờ nhắc tính từ giờ làm việc mặc định (`src/lib/workTime.ts` → `reminderStart`), Edge Function có bản sao logic `reminderStarts`. Hai kiểu nhắc bật/tắt độc lập: tin (`ReminderToast` / thông báo hệ thống) và báo thức (`AlarmOverlay` + `alarmStore`).
- **Cài đặt** đồng bộ 2 chiều với `user_settings` qua cờ `dirty` trong `settingsStore` (đẩy nếu dirty, ngược lại kéo về).
- **Quick Add tiếng Việt**: `src/lib/quickAdd.ts` (`parseQuickAdd`) — dùng ranh giới từ Unicode `(?<![\p{L}\p{N}])`; "t" trần chỉ khớp kèm số (`t2`…`t7`).
- **Thêm nhanh**: `openNewTask` mở `QuickCreateSheet` (việc mẫu / cơ sở / ngày / giờ), nút "Chi tiết" → `openFullNewTask` (TaskSheet). Danh sách ở `settingsStore` (`places`, `quickTasks`), hàm ở `src/lib/presets.ts`. Cơ sở lưu vào `tasks.tags` (giữ chữ hoa, tag khác viết thường), hiện dạng "CS2 · Tên việc" trên lịch và lời nhắc (Edge Function có bản sao `titleWithPlace`).
- **Bảo mật**: RLS mọi bảng + storage; helper SECURITY DEFINER (`can_view_task`, `can_edit_task`, `is_task_owner`, …) để tránh đệ quy policy; chia sẻ qua RPC `share_task_with_email` / `share_calendar_with_email`. Không bao giờ đưa service_role key hoặc VAPID private key vào env phía client (chỉ `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY`).

## SQL migrations (`supabase/migrations/`)
Chạy lần lượt trong Supabase SQL Editor, mỗi file idempotent, có header (phiên bản/mục đích/thứ tự):
001 schema gốc → 002 sub_tasks + attachments + bucket → 003 chia sẻ → 004 RLS → 005 push + pg_cron (thay `YOUR_PROJECT_REF`, `YOUR_CRON_SECRET`) → 006 realtime → 007 GRANT quyền bảng (project Supabase mới không tự cấp; bảng mới phải tự GRANT cho `authenticated`/`service_role`) → 008 cài đặt mặc định (giờ làm, ngày nghỉ, kiểu nhắc; cần deploy lại Edge Function) → 009 danh sách bấm nhanh (`places`, `quick_tasks`; cũng cần deploy lại).
Thay đổi schema mới → tạo file `010_…sql` mới theo cùng format, không sửa file cũ đã chạy.

## Quy ước
- Icon lucide: dùng tên mới (CircleCheck, LoaderCircle, TriangleAlert, ChartColumn…), không dùng alias cũ.
- Kiểu React: import có tên (`import type { ReactNode, PointerEvent } from 'react'`).
- Icon PNG trong `public/icons` được sinh bằng PowerShell System.Drawing (không có Node lúc đó).

## Giới hạn đã biết
- iOS: push chỉ khi đã cài PWA (16.4+), không có rung và Background Sync.
- Âm thanh tuỳ chỉnh chỉ phát khi app đang mở.
- Edge Function tính lặp theo mili-giây/ngày (đúng cho Asia/Ho_Chi_Minh, không có DST).
- LWW so sánh đồng hồ client với server.
