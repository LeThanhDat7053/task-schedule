# 📅 Lịch Việc — Task & Schedule PWA

Ứng dụng lịch + ghi chú công việc kiểu **“sáng nay / sáng mai có gì?”**, mobile-first, **offline-first**, cài được lên màn hình chính, có nhắc việc kiểu báo thức (cả khi app đóng).

**Stack:** React 19 + Vite + TypeScript · Tailwind CSS v4 + component kiểu shadcn/ui · TanStack Query + Zustand · Dexie (IndexedDB) · Supabase (Auth, Postgres + RLS, Storage, Realtime, Edge Functions, pg_cron) · vite-plugin-pwa (Workbox) · Netlify

> Phân tích yêu cầu, thứ tự ưu tiên và cấu trúc thư mục: xem [docs/ROADMAP.md](docs/ROADMAP.md)

---

## ✨ Tính năng

| | |
|---|---|
| 🔐 Auth | Email/mật khẩu, Google, quên mật khẩu, bảo vệ route |
| ✅ Task | Tiêu đề, mô tả, ngày, giờ bắt đầu – kết thúc, cả ngày, ưu tiên, trạng thái, danh mục, tag, checklist, file đính kèm |
| 🔁 Lặp lại | Hàng ngày / tuần (chọn thứ: “mỗi thứ 2, 4, 6”) / tháng, mỗi N lần, ngày kết thúc; hoàn thành riêng từng lần |
| 👆 Thêm nhanh | Nút **+**: bấm việc mẫu → cơ sở (CS1, CS2…) → ngày → Lưu. Danh sách tự thêm / xoá được |
| ⚡ Quick Add | `Họp CS2 9h sáng mai`, `Gym 6h mỗi t2 t4 t6`, `Nộp báo cáo 25/12 chiều #work !`, `Uống thuốc 8h tối hàng ngày nhắc` · 🎤 nhập bằng giọng nói (vi-VN) |
| 🗓️ Lịch | View Ngày (timeline theo giờ), Tuần (lưới 7 cột), Tháng; Hôm qua / Hôm nay / Ngày mai / chọn ngày; xem trước “Sáng mai có gì” |
| 🔎 Tìm & lọc | Tìm không dấu (gõ “hop” ra “Họp”), lọc theo trạng thái / ưu tiên / tag / danh mục |
| 🔔 Thông báo | Nhắc trước 0–1440 phút, bật/tắt toàn cục & theo task, Web Push khi app đóng, chọn âm thanh & kiểu rung |
| 📴 Offline | Xem / tạo / sửa / xoá khi offline → tự đồng bộ khi có mạng (Background Sync), giải quyết xung đột |
| 📱 UX | Bottom nav + FAB, vuốt phải = xong, vuốt trái = xoá (có hoàn tác), nhấn giữ = menu nhanh, kéo-thả sắp xếp, pull-to-refresh, haptic, dark mode, skeleton, Focus mode |
| 👥 Cộng tác | Chia sẻ 1 task hoặc cả lịch (xem / sửa), Realtime đa thiết bị |
| 📊 Thống kê | Hoàn thành tuần này, streak, biểu đồ 7 ngày, xuất CSV / JSON / PDF |
| 📲 PWA | Manifest, icon, splash, shortcuts (Thêm việc / Hôm nay / Lịch tháng), nhắc khi có bản cập nhật |

---

## 1. Yêu cầu

- **Node.js 22+** (bản LTS ở <https://nodejs.org>, hoặc `winget install OpenJS.NodeJS.LTS`)
- Tài khoản [Supabase](https://supabase.com) (gói miễn phí là đủ)
- (Tuỳ chọn) [Supabase CLI](https://supabase.com/docs/guides/cli) để deploy Edge Function: `npm i -g supabase` hoặc `scoop install supabase`
- (Tuỳ chọn) Tài khoản Netlify + Git

## 2. Setup Supabase

### 2.1 Tạo project
Supabase Dashboard → **New project** → chọn region gần (Singapore) → đợi khởi tạo xong.

### 2.2 Chạy SQL theo thứ tự
Vào **SQL Editor → New query**, mở từng file trong `supabase/migrations/`, copy **toàn bộ** nội dung, dán vào rồi bấm **Run**. Chạy **đúng thứ tự**:

| # | File | Nội dung |
|---|---|---|
| 1 | `001_initial_schema.sql` | profiles, user_settings, categories, tasks, trigger `updated_at`/`version`, tự tạo profile khi đăng ký |
| 2 | `002_add_subtasks_and_attachments.sql` | sub_tasks, attachments, bucket Storage `attachments` (private, 10 MB) |
| 3 | `003_add_sharing_and_collaboration.sql` | task_shares, calendar_shares, RPC chia sẻ theo email |
| 4 | `004_add_rls_policies.sql` | **Toàn bộ RLS policies** (bảng + Storage) |
| 5 | `005_add_push_notifications.sql` | push_subscriptions, notification_log, lịch pg_cron (xem 2.5) |
| 6 | `006_enable_realtime.sql` | Bật Realtime cho các bảng |
| 7 | `007_grant_table_privileges.sql` | Cấp quyền bảng cho người dùng đã đăng nhập và Edge Function |
| 8 | `008_add_default_settings.sql` | Giờ làm việc, ngày nghỉ, kiểu nhắc (tin / báo thức). Chạy xong phải deploy lại Edge Function |
| 9 | `009_add_quick_presets.sql` | Danh sách cơ sở và việc mẫu để bấm nhanh. Deploy lại Edge Function để thông báo ghi kèm cơ sở |

- Mọi file đều **chạy lại được** (idempotent).
- RLS được bật ngay khi tạo bảng (mặc định chặn tất cả) → giữa bước 1 và 4 không lộ dữ liệu, nhưng app chỉ chạy được **sau khi xong bước 4**.

### 2.3 Auth
- **Authentication → URL Configuration**
  - *Site URL*: `http://localhost:5173` (lúc dev) → đổi thành URL Netlify khi deploy
  - *Redirect URLs*: thêm `http://localhost:5173/**` và `https://<site>.netlify.app/**`
- **Email**: mặc định yêu cầu xác nhận email. Muốn test nhanh thì tắt *Confirm email* trong Authentication → Providers → Email.
- **Google (tuỳ chọn)**: Google Cloud Console → tạo OAuth Client (Web) → Authorized redirect URI = `https://<project-ref>.supabase.co/auth/v1/callback` → dán Client ID/Secret vào Authentication → Providers → Google.

### 2.4 Lấy API key
**Project Settings → API**: copy `Project URL` và `anon public` key (hoặc *publishable key*).

### 2.5 Web Push khi app đóng (Edge Function + pg_cron)

```bash
# 1) Tạo cặp khoá VAPID (chỉ làm 1 lần)
npx web-push generate-vapid-keys

# 2) Liên kết project & đặt secrets
supabase login
supabase link --project-ref <project-ref>
supabase secrets set VAPID_PUBLIC_KEY=<public> VAPID_PRIVATE_KEY=<private> \
  VAPID_SUBJECT=mailto:you@example.com CRON_SECRET=<chuỗi-ngẫu-nhiên-dài>

# 3) Deploy function (tắt kiểm tra JWT vì pg_cron gọi bằng CRON_SECRET)
supabase functions deploy send-due-notifications --no-verify-jwt
```

4) Mở `005_add_push_notifications.sql`, thay `YOUR_PROJECT_REF` và `YOUR_CRON_SECRET` (trùng `CRON_SECRET` ở trên) → chạy lại file trong SQL Editor.
5) Kiểm tra: **Database → Cron Jobs** thấy `send-due-notifications` chạy mỗi phút; **Edge Functions → Logs** thấy `{"ok":true,…}`.

> Không có Supabase CLI? Có thể tạo function trong Dashboard (**Edge Functions → Deploy a new function → Via Editor**), dán nội dung `supabase/functions/send-due-notifications/index.ts`, tắt *Enforce JWT verification*, và đặt secrets ở **Edge Functions → Secrets**.

## 3. Chạy local

```bash
cd C:\Users\datth\task-schedule-pwa
npm install
copy .env.example .env.local     # rồi điền giá trị
npm run dev                      # http://localhost:5173
```

`.env.local`:

```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-or-publishable-key>
VITE_VAPID_PUBLIC_KEY=<vapid-public-key>
```

Các lệnh khác: `npm run build` (typecheck + build) · `npm run preview` (chạy bản build, **nên dùng để test PWA/offline**) · `npm run typecheck`.

**Test trên điện thoại cùng mạng Wi-Fi:** `npm run dev -- --host`, mở `http://<ip-máy>:5173`. Lưu ý: Service Worker, Push và micro chỉ chạy trên **HTTPS hoặc localhost** → nên test trên bản Netlify, hoặc dùng tunnel (`npx cloudflared tunnel --url http://localhost:4173`).

## 4. Deploy Netlify

**Cách 1 — Git (khuyên dùng)**
1. Push code lên GitHub/GitLab.
2. Netlify → **Add new site → Import an existing project** → chọn repo. Build command và publish dir đã có sẵn trong `netlify.toml` (`npm run build` → `dist`).
3. **Site configuration → Environment variables**: thêm `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY`.
4. Deploy. Sau đó cập nhật *Site URL / Redirect URLs* trong Supabase Auth (mục 2.3).

**Cách 2 — CLI**
```bash
npm i -g netlify-cli
netlify login
netlify init                 # hoặc: netlify link
netlify env:set VITE_SUPABASE_URL https://<ref>.supabase.co
netlify env:set VITE_SUPABASE_ANON_KEY <key>
netlify env:set VITE_VAPID_PUBLIC_KEY <key>
netlify deploy --build --prod
```

> Biến `VITE_*` được nhúng lúc **build** → đổi biến xong phải deploy lại.
> Anon key được phép công khai; dữ liệu được bảo vệ bằng RLS. **Không bao giờ** đặt `service_role` key hay VAPID private key vào biến `VITE_*`.

## 5. Test offline

1. `npm run build && npm run preview` (hoặc dùng bản Netlify), đăng nhập, mở vài trang để dữ liệu được tải về máy.
2. DevTools → **Application → Service Workers**: thấy `sw.js` *activated*. **Cache Storage** có `workbox-precache-…`.
3. **Network → Offline** (hoặc bật chế độ máy bay trên điện thoại).
4. Tải lại trang → app vẫn mở; có banner vàng “Đang offline”.
5. Tạo / sửa / hoàn thành / xoá task → biểu tượng đồng bộ trên header hiện số thay đổi đang chờ.
6. Bật mạng lại → tự đồng bộ (Chrome dùng Background Sync; các trình duyệt khác đồng bộ khi có sự kiện `online` hoặc khi mở lại app). Kiểm tra bảng `tasks` trong Supabase.
7. **Thử xung đột:** mở app ở 2 trình duyệt; tắt mạng trình duyệt A, sửa cùng 1 task ở cả A và B; bật mạng A → bản sửa sau cùng được giữ, có thông báo “Xung đột …”.

Dữ liệu offline nằm ở **Application → IndexedDB → task-schedule-pwa** (bảng `tasks`, `outbox`…).

## 6. Test thông báo

**Khi app đang mở (thông báo cục bộ):**
1. Cài đặt → *Quyền thông báo* → **Cho phép** → **Gửi thông báo thử**.
2. Tạo task bắt đầu sau 3 phút, bật *Nhắc việc* = “Đúng giờ” hoặc “5 phút trước” → để app mở (có thể ở nền).

**Khi app đóng (Web Push):**
1. Hoàn thành mục 2.5 và đã có `VITE_VAPID_PUBLIC_KEY`.
2. Cài đặt → bật **Nhắc cả khi app đóng (Web Push)** → bảng `push_subscriptions` có 1 dòng mới.
3. Tạo task bật nhắc, giờ nhắc rơi vào ~2–3 phút tới → **đóng hẳn app/tab**.
4. Đến giờ sẽ có thông báo (độ trễ ≤ 1 phút vì cron chạy mỗi phút). Bấm vào thông báo → mở đúng task.
5. Gỡ lỗi: Edge Functions → Logs; bảng `notification_log`; DevTools → Application → Service Workers → nút **Push** để giả lập push.

**Theo nền tảng:**
- **Android Chrome / Desktop Chrome, Edge**: hỗ trợ đầy đủ.
- **iPhone/iPad (iOS 16.4+)**: *phải* mở bằng Safari → Chia sẻ → **Thêm vào MH chính**, mở app từ icon, rồi mới bật thông báo. iOS không hỗ trợ rung và Background Sync.
- Âm thanh tuỳ chỉnh và báo thức reo liên tục chỉ chạy khi app đang mở; khi app đóng, máy chỉ hiện thông báo và âm thanh do hệ điều hành quyết định.

## 7. Cài đặt PWA

- **Android/Chrome/Edge**: Cài đặt → *Cài lên màn hình chính* → **Cài đặt**, hoặc menu ⋮ → *Cài đặt ứng dụng*.
- **iOS**: Safari → nút Chia sẻ → *Thêm vào MH chính*.
- Nhấn giữ icon app (Android) để thấy shortcut: **Thêm việc**, **Hôm nay**, **Lịch tháng**.
- Kiểm tra bằng DevTools → **Lighthouse → PWA**, hoặc **Application → Manifest**.

## 8. Kiến trúc dữ liệu & đồng bộ

```
UI (React) ──useLiveQuery──▶ IndexedDB (Dexie) ◀── taskRepo (ghi local + outbox)
                                   ▲    │
                              pull │    │ push (outbox)
                                   │    ▼
                         Supabase Postgres (RLS)  ──Realtime──▶ báo client pull lại
                                   │
                     pg_cron (1 phút) → Edge Function → Web Push → Service Worker
```

- **Push:** `UPDATE … WHERE id = ? AND version = baseVersion`; nếu 0 dòng bị ảnh hưởng thì có xung đột → so `updated_at`, bản mới hơn thắng.
- **Pull:** `updated_at > mốc lần pull trước` (theo giờ server, có phân trang); dòng đang chờ đẩy sẽ không bị ghi đè.
- **Xoá mềm** (`deleted_at`) để thiết bị khác cũng nhận được lệnh xoá.
- **TanStack Query** dùng cho dữ liệu chỉ có khi online (file đính kèm, danh sách chia sẻ); **Zustand** giữ trạng thái UI, cài đặt và trạng thái đồng bộ.

## 9. Bảo mật

- RLS trên **mọi bảng** và trên Storage: mỗi user chỉ thấy dữ liệu của mình, cộng với task/lịch được chia sẻ cho họ.
- Không ai được đổi `user_id` của task (có trigger chặn), kể cả người có quyền sửa.
- Chia sẻ qua RPC `SECURITY DEFINER` nên không lộ danh sách email người dùng.
- Edge Function kiểm tra `CRON_SECRET`; `service_role` key chỉ nằm trên server.
- Đăng xuất sẽ xoá dữ liệu local; đổi tài khoản trên cùng thiết bị cũng tự xoá dữ liệu của tài khoản cũ.

## 10. Xử lý sự cố

| Triệu chứng | Cách xử lý |
|---|---|
| Màn hình “Chưa cấu hình Supabase” | Thiếu `.env.local` hoặc biến trên Netlify → thêm biến rồi chạy lại / deploy lại |
| `permission denied for table …` | Chưa chạy `007_grant_table_privileges.sql` |
| `row-level security` | Chưa chạy `004_add_rls_policies.sql` |
| Đăng nhập Google quay về trang lỗi | Kiểm tra Redirect URLs trong Supabase và redirect URI trong Google Console |
| Không nhận push khi app đóng | Xem log Edge Function; kiểm tra cron job đã thay `YOUR_PROJECT_REF`/`YOUR_CRON_SECRET`; iOS phải cài PWA trước |
| Không thấy bản mới sau khi deploy | Đóng hết tab rồi mở lại, hoặc bấm “Cập nhật” trên thông báo có phiên bản mới |
| Dữ liệu lệch giữa các máy | Cài đặt → *Tải lại toàn bộ dữ liệu từ máy chủ* |
