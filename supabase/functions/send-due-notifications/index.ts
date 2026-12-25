// =============================================================================
// Edge Function: send-due-notifications
// -----------------------------------------------------------------------------
// Được pg_cron gọi MỖI PHÚT (xem 005_add_push_notifications.sql).
// 1. Lấy các task bật thông báo của những user đang bật thông báo
// 2. Tính thời điểm nhắc = (giờ bắt đầu của lần xảy ra) - notify_before
//    Việc không đặt giờ (all_day) → dùng giờ làm việc mặc định trong user_settings
// 3. Nếu thời điểm nhắc nằm trong cửa sổ [now - 2 phút, now] và chưa gửi
//    → gửi Web Push tới mọi thiết bị của user, ghi notification_log
//
// Secrets cần đặt (supabase secrets set ...):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (vd: mailto:you@example.com)
//   CRON_SECRET  (trùng với giá trị trong 005_add_push_notifications.sql)
// SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY được Supabase tự cung cấp.
//
// Deploy: supabase functions deploy send-due-notifications --no-verify-jwt
// =============================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

type Freq = 'daily' | 'weekly' | 'monthly';
interface RecurrenceRule {
  freq: Freq;
  interval?: number;
  byWeekday?: number[];
  until?: string | null;
}
interface TaskRow {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  start_time: string;
  all_day: boolean;
  created_at: string;
  priority: string;
  status: string;
  is_recurring: boolean;
  recurrence_rule: RecurrenceRule | null;
  completed_dates: string[];
  tags: string[] | null;
  notify_before: number;
}
interface SettingsRow {
  user_id: string;
  notifications_enabled: boolean;
  vibration_pattern: number[] | null;
  timezone: string | null;
  // Các cột thêm ở 008 (undefined nếu chưa chạy migration)
  work_shifts?: { start: string; end: string }[] | null;
  notify_message?: boolean;
  notify_alarm?: boolean;
  places?: string[]; // 009: cơ sở / nơi làm
}

const DEFAULT_SHIFT_STARTS = [7 * 60 + 30, 13 * 60 + 30];
const ALARM_VIBRATION = [500, 200, 500, 200, 500, 200, 500];

const WINDOW_MS = 2 * 60 * 1000; // cửa sổ quét: 2 phút (cron chạy mỗi phút → có dư phòng trễ)
const DAY_MS = 24 * 60 * 60 * 1000;

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
);

/** Độ lệch (ms) của một timezone so với UTC tại thời điểm `at`. */
function tzOffsetMs(timeZone: string, at: Date): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(at);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    return asUtc - at.getTime();
  } catch {
    return 7 * 60 * 60 * 1000; // fallback: Asia/Ho_Chi_Minh
  }
}

/** Ngày địa phương dạng YYYY-MM-DD của một thời điểm. */
function localDateKey(ms: number, offset: number): string {
  return new Date(ms + offset).toISOString().slice(0, 10);
}

/** Số ngày lịch giữa 2 ngày địa phương (b - a). */
function dayDiff(aKey: string, bKey: string): number {
  return Math.round((Date.parse(bKey) - Date.parse(aKey)) / DAY_MS);
}

/**
 * Trả về các thời điểm bắt đầu (ms) của task có thể cần nhắc quanh "now".
 * Logic phải khớp với src/lib/recurrence.ts ở frontend.
 */
function candidateStarts(task: TaskRow, nowMs: number, offset: number): number[] {
  const start = Date.parse(task.start_time);
  if (!task.is_recurring || !task.recurrence_rule) return [start];

  const rule = task.recurrence_rule;
  const interval = Math.max(1, rule.interval ?? 1);
  const startKey = localDateKey(start, offset);
  const results: number[] = [];

  // Lần xảy ra cần nhắc phải có start trong [now + notify - window, now + notify]
  const target = nowMs + task.notify_before * 60_000;
  for (let delta = -1; delta <= 1; delta++) {
    const n = Math.floor((target - start) / DAY_MS) + delta;
    if (n < 0) continue;
    const occ = start + n * DAY_MS; // cùng giờ:phút như ngày bắt đầu
    const key = localDateKey(occ, offset);
    if (rule.until && key > rule.until) continue;
    const diff = dayDiff(startKey, key);
    const weekday = new Date(occ + offset).getUTCDay();

    let ok = false;
    if (rule.freq === 'daily') {
      ok = diff % interval === 0;
    } else if (rule.freq === 'weekly') {
      const days = rule.byWeekday?.length ? rule.byWeekday : [new Date(start + offset).getUTCDay()];
      // tuần tính từ Thứ 2 (giống frontend: weekStartsOn = 1)
      const startMonday = Date.parse(startKey) - ((new Date(Date.parse(startKey)).getUTCDay() + 6) % 7) * DAY_MS;
      const occMonday = Date.parse(key) - ((new Date(Date.parse(key)).getUTCDay() + 6) % 7) * DAY_MS;
      const weeks = Math.round((occMonday - startMonday) / (7 * DAY_MS));
      ok = days.includes(weekday) && weeks % interval === 0;
    } else if (rule.freq === 'monthly') {
      const s = new Date(start + offset);
      const o = new Date(occ + offset);
      const months = (o.getUTCFullYear() - s.getUTCFullYear()) * 12 + (o.getUTCMonth() - s.getUTCMonth());
      ok = o.getUTCDate() === s.getUTCDate() && months % interval === 0;
    }
    if (ok && !(task.completed_dates ?? []).includes(key)) results.push(occ);
  }
  return results;
}

/** Phút bắt đầu của từng ca làm việc. */
function shiftStarts(st: SettingsRow | undefined): number[] {
  const list = (Array.isArray(st?.work_shifts) ? st.work_shifts : [])
    .map((s) => /^(\d{2}):(\d{2})$/.exec(s?.start ?? ''))
    .filter((m) => m !== null)
    .map((m) => Number(m[1]) * 60 + Number(m[2]));
  return list.length ? list : DEFAULT_SHIFT_STARTS;
}

/**
 * Thời điểm bắt đầu dùng để nhắc. Việc không đặt giờ: đầu ca sáng; nếu việc được tạo
 * khi giờ nhắc ca sáng đã qua thì đầu ca chiều. Khớp với src/lib/workTime.ts.
 */
function reminderStarts(task: TaskRow, nowMs: number, offset: number, starts: number[]): number[] {
  if (!task.all_day) return candidateStarts(task, nowMs, offset);
  const created = Date.parse(task.created_at);
  const lead = task.notify_before * 60_000;
  return starts.flatMap((min, i) => {
    const shifted = { ...task, start_time: new Date(Date.parse(task.start_time) + min * 60_000).toISOString() };
    return candidateStarts(shifted, nowMs, offset).filter((occ) => {
      const midnight = occ - min * 60_000;
      return starts.findIndex((m) => midnight + m * 60_000 - lead > created) === i;
    });
  });
}

/** "CS2 · Sự kiện" — khớp với titleWithPlace trong src/lib/presets.ts. */
function titleWithPlace(task: TaskRow, places: string[] | undefined): string {
  const at = (places ?? []).filter((p) => (task.tags ?? []).some((t) => t.toLowerCase() === p.toLowerCase()));
  return at.length ? `${at.join(', ')} · ${task.title}` : task.title;
}

function formatTime(ms: number, offset: number): string {
  const d = new Date(ms + offset);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

Deno.serve(async (req) => {
  // Chỉ cho phép pg_cron (hoặc bạn) gọi bằng CRON_SECRET
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('Authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  const now = Date.now();
  const stats = { checked: 0, due: 0, sent: 0, failed: 0, removedSubs: 0 };

  try {
    // 1. Ai đang có thiết bị đăng ký push?
    const { data: subs, error: subErr } = await supabase
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth');
    if (subErr) throw subErr;
    if (!subs?.length) return Response.json({ ok: true, ...stats });

    const userIds = [...new Set(subs.map((s) => s.user_id))];

    const { data: settings } = await supabase
      .from('user_settings')
      .select('*') // '*' để vẫn chạy được khi chưa có các cột của 008
      .in('user_id', userIds);
    const settingsMap = new Map<string, SettingsRow>((settings ?? []).map((s) => [s.user_id, s as SettingsRow]));
    const activeUsers = userIds.filter((id) => {
      const st = settingsMap.get(id);
      return st?.notifications_enabled !== false && (st?.notify_message !== false || st?.notify_alarm === true);
    });
    if (!activeUsers.length) return Response.json({ ok: true, ...stats });

    // 2. Task bật thông báo: task thường trong 8 ngày tới + mọi task lặp lại
    const horizon = new Date(now + 8 * DAY_MS).toISOString();
    const past = new Date(now - DAY_MS).toISOString();
    const { data: tasks, error: taskErr } = await supabase
      .from('tasks')
      .select('id, user_id, title, description, start_time, all_day, created_at, priority, status, is_recurring, recurrence_rule, completed_dates, tags, notify_before')
      .eq('notify_enabled', true)
      .is('deleted_at', null)
      .neq('status', 'done')
      .not('start_time', 'is', null)
      .in('user_id', activeUsers)
      .or(`is_recurring.eq.true,and(start_time.gte.${past},start_time.lte.${horizon})`);
    if (taskErr) throw taskErr;

    // 3. Tính lần nhắc đến hạn
    const due: { task: TaskRow; occ: number }[] = [];
    for (const task of (tasks ?? []) as TaskRow[]) {
      stats.checked++;
      const st = settingsMap.get(task.user_id);
      const offset = tzOffsetMs(st?.timezone ?? 'Asia/Ho_Chi_Minh', new Date(now));
      for (const occ of reminderStarts(task, now, offset, shiftStarts(st))) {
        const fireAt = occ - task.notify_before * 60_000;
        if (fireAt <= now && fireAt > now - WINDOW_MS) due.push({ task, occ });
      }
    }
    stats.due = due.length;

    // 4. Gửi push (notification_log có UNIQUE(task_id, occurrence_at) → không gửi trùng)
    for (const { task, occ } of due) {
      const occIso = new Date(occ).toISOString();
      const { error: logErr } = await supabase
        .from('notification_log')
        .insert({ task_id: task.id, user_id: task.user_id, occurrence_at: occIso });
      if (logErr) continue; // đã gửi rồi (vi phạm unique) hoặc lỗi → bỏ qua

      const st = settingsMap.get(task.user_id);
      const offset = tzOffsetMs(st?.timezone ?? 'Asia/Ho_Chi_Minh', new Date(now));
      const mins = task.notify_before;
      const when = mins === 0 ? 'Bắt đầu ngay' : mins < 60 ? `Còn ${mins} phút` : `Còn ${Math.round(mins / 60)} giờ`;
      const payload = JSON.stringify({
        title: titleWithPlace(task, st?.places),
        body: `${task.all_day ? 'Việc hôm nay' : `${when} • ${formatTime(occ, offset)}`}${task.description ? ` — ${task.description.slice(0, 80)}` : ''}`,
        // Tag trùng với tag thông báo cục bộ ở client → không hiện 2 lần
        tag: `${task.id}:${occIso}`,
        url: `/?task=${task.id}&date=${localDateKey(occ, offset)}`,
        taskId: task.id,
        priority: task.priority,
        alarm: st?.notify_alarm === true,
        vibrate: st?.notify_alarm ? ALARM_VIBRATION : (st?.vibration_pattern ?? [200, 100, 200]),
      });

      for (const sub of subs.filter((s) => s.user_id === task.user_id)) {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
            { TTL: 60 * 30, urgency: task.priority === 'high' ? 'high' : 'normal' },
          );
          stats.sent++;
          await supabase.from('push_subscriptions').update({ last_used_at: new Date().toISOString() }).eq('id', sub.id);
        } catch (err) {
          stats.failed++;
          const code = (err as { statusCode?: number }).statusCode;
          // 404/410: subscription hết hạn → xoá
          if (code === 404 || code === 410) {
            await supabase.from('push_subscriptions').delete().eq('id', sub.id);
            stats.removedSubs++;
          } else {
            console.error('push error', code, (err as Error).message);
          }
        }
      }
    }

    return Response.json({ ok: true, ...stats });
  } catch (err) {
    console.error(err);
    return Response.json({ ok: false, error: (err as Error).message, ...stats }, { status: 500 });
  }
});
