# Phân tích yêu cầu & lộ trình phát triển

## 1. Phân tích

| Nhóm | Điểm khó / quyết định kiến trúc |
|---|---|
| **Offline-first** | UI đọc/ghi **IndexedDB (Dexie)**, không gọi Supabase trực tiếp. Mọi thay đổi vào hàng đợi `outbox`; sync engine đẩy lên khi có mạng. Nhờ vậy app chạy giống nhau khi online và offline. |
| **Đồng bộ đa thiết bị** | Pull theo `updated_at` (giờ server) + Realtime báo có thay đổi. Xung đột: optimistic lock theo cột `version` (`UPDATE … WHERE version = base`), thua thì so `updated_at` → **Last-Write-Wins** và báo người dùng. Xoá mềm (`deleted_at`) để các thiết bị khác biết dòng đã bị xoá. |
| **Thông báo khi app đóng** | Trình duyệt không cho phép hẹn giờ thông báo cục bộ khi app đóng (Notification Triggers đã bị huỷ). Cần **Web Push từ server**: pg_cron (mỗi phút) → Edge Function → `web-push`. Khi app đang mở: `setTimeout` + `showNotification`. Hai cách dùng chung `tag` nên không bị trùng. |
| **Lặp lại** | Lưu 1 dòng với `recurrence_rule` (jsonb), sinh các lần xảy ra phía client (`lib/recurrence.ts`) và cùng logic đó ở Edge Function. Hoàn thành từng lần lặp lưu trong `completed_dates[]`. |
| **Chia sẻ** | `task_shares` (1 task) + `calendar_shares` (cả lịch), quyền view/edit, enforce bằng RLS. Các hàm `SECURITY DEFINER` để tránh RLS gọi đệ quy lẫn nhau. |
| **Mobile UX** | Bottom nav + FAB, bottom sheet, vuốt (hoàn thành/xoá), nhấn giữ (menu nhanh), kéo-thả bằng tay cầm (không đụng vào cử chỉ vuốt), pull-to-refresh, rung (haptic), safe-area cho iPhone. |
| **Giới hạn nền tảng** | iOS: Web Push chỉ chạy khi đã “Thêm vào MH chính” (iOS 16.4+), không có Vibration API, không có Background Sync. Âm thanh thông báo khi app đóng do hệ điều hành quyết định. |

## 2. Thứ tự ưu tiên

### Giai đoạn 1 — MVP (đã làm)
1. Auth: đăng ký, đăng nhập, Google, quên mật khẩu, bảo vệ route
2. Layout mobile-first: bottom nav, FAB, header, dark mode
3. Task CRUD: đủ các trường (giờ, ưu tiên, trạng thái, tag, danh mục)
4. Lịch: view Ngày / Tuần / Tháng, chuyển ngày nhanh
5. Offline-first: IndexedDB + outbox + sync + PWA app shell

### Giai đoạn 2 — Cốt lõi nâng cao (đã làm)
6. Thông báo: cục bộ + Web Push (Edge Function + pg_cron), bật/tắt toàn cục và theo task
7. Lặp lại thông minh (hàng ngày / theo thứ trong tuần / hàng tháng / ngày kết thúc)
8. Quick Add hiểu tiếng Việt + nhập bằng giọng nói
9. Checklist (sub-tasks), file đính kèm (Storage)
10. Vuốt / nhấn giữ / kéo-thả / pull-to-refresh / haptic / Focus mode
11. Tìm kiếm không dấu + bộ lọc

### Giai đoạn 3 — Cộng tác & báo cáo (đã làm)
12. Chia sẻ task / cả lịch (view / edit), Realtime
13. Thống kê (tuần này, streak, 7 ngày), xuất CSV / JSON / PDF
14. Giải quyết xung đột đa thiết bị

### Giai đoạn 4 — Đề xuất làm tiếp
- Ngoại lệ cho từng lần lặp (sửa / bỏ riêng 1 lần mà không đổi cả chuỗi)
- Snooze (báo lại sau 10 phút) từ thông báo — cần lưu snooze phía server
- Gộp xung đột theo từng trường thay vì cả dòng
- Widget màn hình chính (hiện chỉ thử nghiệm trên Windows 11), Share Target API
- Nhập từ Google Calendar (.ics), test E2E (Playwright), i18n

## 3. Cấu trúc thư mục

```
task-schedule-pwa/
├─ index.html                  # splash, theme-color, iOS meta
├─ vite.config.ts              # Vite + Tailwind v4 + vite-plugin-pwa (manifest, shortcuts)
├─ netlify.toml                # build, SPA redirect, header cache
├─ public/                     # favicon.svg, icons/*.png, apple-touch-icon
├─ supabase/
│  ├─ migrations/001…006_*.sql # chạy lần lượt trong SQL Editor
│  └─ functions/send-due-notifications/index.ts   # Edge Function gửi Web Push
├─ docs/ROADMAP.md
└─ src/
   ├─ main.tsx, App.tsx        # router, QueryClient, ProtectedRoute
   ├─ sw.ts                    # Service Worker: precache, push, notificationclick, sync
   ├─ index.css                # Tailwind v4 + biến màu shadcn (light/dark)
   ├─ types/                   # kiểu dữ liệu domain
   ├─ lib/                     # supabase, db (Dexie), recurrence, quickAdd, export, feedback, errors, utils
   ├─ services/                # taskRepo (local-first), sync, notifications, remote (Storage/chia sẻ), session
   ├─ stores/                  # Zustand: ui, settings, sync
   ├─ contexts/AuthContext.tsx
   ├─ hooks/                   # useTasks (liveQuery), useGestures, useSystem
   ├─ components/
   │  ├─ ui/                   # Button, Input, Sheet, Switch, Segmented… (kiểu shadcn)
   │  ├─ layout/               # AppLayout, BottomNav, PageHeader, OfflineBanner, UpdatePrompt
   │  ├─ tasks/                # TaskItem, SortableTaskList, TaskSheet, QuickAddBar, FilterBar…
   │  └─ calendar/             # DateStrip, DayTimeline, WeekGrid, MonthGrid, layout
   └─ pages/                   # Today, Calendar, Search, Stats, Settings, auth/*
```
