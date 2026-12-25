// =============================================================================
// Notifications
//  1. Nhắc CỤC BỘ khi app đang mở / chạy nền gần đây: setTimeout →
//     ServiceWorkerRegistration.showNotification (+ âm thanh + rung).
//  2. Web Push khi app ĐÓNG: đăng ký PushSubscription, lưu vào bảng
//     push_subscriptions; Edge Function "send-due-notifications" gửi push.
//  Cả hai dùng chung `tag` = `${taskId}:${occurrenceStartISO}` ⇒ hệ điều hành
//  gộp lại, người dùng không nhận 2 thông báo cho cùng 1 lần nhắc.
// =============================================================================
import { addHours, format } from 'date-fns';
import { toast } from 'sonner';
import { playSound, SOUNDS, vibrate, VIBRATION_PATTERNS, type VibrationName } from '@/lib/feedback';
import { db } from '@/lib/db';
import { titleWithPlace } from '@/lib/presets';
import { supabase } from '@/lib/supabase';
import { useSettings } from '@/stores/settingsStore';
import type { TaskOccurrence } from '@/types';
import { useAlarms } from '@/stores/alarmStore';
import { reminderStart, validateShifts, type WorkShift } from '@/lib/workTime';
import { showReminderToast } from '@/components/ReminderToast';

export const notificationSupported = typeof window !== 'undefined' && 'Notification' in window;
export const pushSupported =
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && notificationSupported;

export function getPermission(): NotificationPermission | 'unsupported' {
  return notificationSupported ? Notification.permission : 'unsupported';
}

export async function requestPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationSupported) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  return Notification.requestPermission();
}

/** Hỏi quyền khi người dùng bật nhắc cho một việc; báo nếu không được cấp. */
export async function askNotifyPermission() {
  const before = getPermission();
  if (before === 'denied') toast.warning('Thông báo đang bị chặn trong cài đặt trình duyệt.');
  else if (before === 'default' && (await requestPermission()) !== 'granted') toast.warning('Bạn chưa cấp quyền thông báo — sẽ không nhận được nhắc.');
}

export function occurrenceTag(occ: TaskOccurrence) {
  return `${occ.task.id}:${occ.start?.toISOString() ?? occ.date}`;
}

/** Hiển thị thông báo qua Service Worker (hoạt động cả trên Android Chrome). */
export async function showNotification(title: string, options: NotificationOptions & { vibrate?: number[] } = {}, withFeedback = true) {
  if (getPermission() !== 'granted') return;
  const { sound, vibration } = useSettings.getState();
  const pattern = [...VIBRATION_PATTERNS[vibration]];
  const opts = {
    icon: '/icons/pwa-192x192.png',
    badge: '/icons/pwa-64x64.png',
    vibrate: pattern,
    silent: sound === 'none' && pattern.length === 0,
    ...options,
  };
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg) await reg.showNotification(title, opts);
    else new Notification(title, opts);
  } catch {
    new Notification(title, opts);
  }
  // Khi app đang hiển thị: tự phát âm thanh / rung tuỳ chỉnh
  if (withFeedback && document.visibilityState === 'visible') {
    playSound(sound);
    if (pattern.length) vibrate(pattern);
  }
}

export async function sendTestNotification() {
  await showNotification('🔔 Thông báo thử', {
    body: 'Thông báo đang hoạt động! Bạn sẽ nhận nhắc việc như thế này.',
    tag: 'test-notification',
    data: { url: '/' },
  });
}

// -----------------------------------------------------------------------------
// Bộ lập lịch nhắc cục bộ
// -----------------------------------------------------------------------------
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const fired = new Set<string>();

function describeLead(mins: number) {
  if (mins === 0) return 'Bắt đầu ngay';
  if (mins < 60) return `Còn ${mins} phút`;
  if (mins < 1440) return `Còn ${Math.round(mins / 60)} giờ`;
  return `Còn ${Math.round(mins / 1440)} ngày`;
}

/**
 * Tới giờ nhắc. Hai kiểu bật/tắt độc lập trong Cài đặt:
 *  - Dạng tin   : đang dùng app → thẻ nhắc trong app; app chạy nền → thông báo hệ thống.
 *  - Dạng báo thức: màn hình báo thức reo liên tục tới khi tắt (kèm thông báo hệ thống nếu app chạy nền).
 */
function fireReminder(occ: TaskOccurrence, lead: string) {
  const { task, end } = occ;
  const { sound, vibration, notifyMessage, notifyAlarm, places } = useSettings.getState();
  const title = titleWithPlace(task, places);
  const focused = document.visibilityState === 'visible' && document.hasFocus();
  const snooze = (minutes: number) => setTimeout(() => void remindAgain(occ), minutes * 60_000);
  const time = task.all_day || !occ.start ? 'Trong ngày' : `${format(occ.start, 'HH:mm')}${end ? ` – ${format(end, 'HH:mm')}` : ''}`;

  if (notifyAlarm) {
    useAlarms.getState().ring({ id: occ.key, title, lead, time: format(new Date(), 'HH:mm'), occ, onSnooze: snooze });
  }
  if (focused) {
    if (!notifyMessage) return;
    showReminderToast(occ, title, lead, snooze);
    if (notifyAlarm) return; // báo thức đã reo
    playSound(sound);
    vibrate([...VIBRATION_PATTERNS[vibration]]);
    return;
  }
  if (!notifyMessage && !notifyAlarm) return;
  void showNotification(
    title,
    {
      body: `${lead} • ${time}${task.description ? `\n${task.description.slice(0, 80)}` : ''}`,
      tag: occurrenceTag(occ),
      requireInteraction: notifyAlarm || task.priority === 'high',
      ...(notifyAlarm ? { vibrate: [...VIBRATION_PATTERNS.alarm] } : {}),
      data: { url: `/?task=${task.id}&date=${occ.date}`, taskId: task.id },
    },
    !notifyAlarm,
  );
}

/** Reo thử màn hình báo thức. */
export function testAlarm() {
  useAlarms.getState().ring({ id: 'test', title: 'Báo thức thử', lead: 'Báo thức sẽ reo như thế này', time: format(new Date(), 'HH:mm'), occ: null });
}

/** Nhắc lại sau khi hoãn — bỏ qua nếu việc đã xong hoặc đã xoá trong lúc chờ. */
async function remindAgain(occ: TaskOccurrence) {
  const t = await db.tasks.get(occ.task.id);
  if (!t || t.deleted_at || (t.is_recurring ? t.completed_dates.includes(occ.date) : t.status === 'done')) return;
  fireReminder({ ...occ, task: t }, 'Nhắc lại');
}

/**
 * Lên lịch nhắc cho các occurrence trong 24h tới. Gọi lại mỗi khi dữ liệu đổi
 * (hàm tự huỷ timer cũ). Trả về số lời nhắc đã đặt.
 */
export function scheduleLocalReminders(occurrences: TaskOccurrence[]): number {
  timers.forEach((t) => clearTimeout(t));
  timers.clear();
  // Không chặn theo quyền thông báo: thẻ nhắc và báo thức trong app không cần quyền đó
  const { notificationsEnabled, notifyMessage, notifyAlarm, workShifts } = useSettings.getState();
  if (!notificationsEnabled || (!notifyMessage && !notifyAlarm)) return 0;

  const now = Date.now();
  const horizon = addHours(now, 24).getTime();

  for (const occ of occurrences) {
    const { task } = occ;
    if (!task.notify_enabled || occ.done || task.deleted_at) continue;
    const start = reminderStart(occ, workShifts);
    if (!start) continue;
    const fireAt = start.getTime() - task.notify_before * 60_000;
    const tag = `${task.id}:${start.toISOString()}`;
    if (fireAt <= now || fireAt > horizon || fired.has(tag) || timers.has(tag)) continue;

    timers.set(
      tag,
      setTimeout(() => {
        fired.add(tag);
        fireReminder(occ, task.all_day ? 'Việc hôm nay' : describeLead(task.notify_before));
      }, fireAt - now),
    );
  }
  return timers.size;
}

// -----------------------------------------------------------------------------
// Web Push subscription
// -----------------------------------------------------------------------------
function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function getPushSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

/** Đăng ký Web Push và lưu lên Supabase. Ném lỗi với thông điệp tiếng Việt. */
export async function subscribePush(): Promise<void> {
  if (!pushSupported) {
    throw new Error('Thiết bị/trình duyệt này không hỗ trợ Web Push. Trên iPhone, hãy "Thêm vào MH chính" trước (iOS 16.4+).');
  }
  const vapid = import.meta.env.VITE_VAPID_PUBLIC_KEY;
  if (!vapid) throw new Error('Chưa cấu hình VITE_VAPID_PUBLIC_KEY');

  const perm = await requestPermission();
  if (perm !== 'granted') throw new Error('Bạn chưa cấp quyền thông báo. Hãy bật trong cài đặt trình duyệt.');

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapid) as BufferSource,
    });
  }
  const json = sub.toJSON();
  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      endpoint: sub.endpoint,
      p256dh: json.keys?.p256dh,
      auth: json.keys?.auth,
      user_agent: navigator.userAgent.slice(0, 250),
    },
    { onConflict: 'endpoint' },
  );
  if (error) throw error;
}

export async function unsubscribePush(): Promise<void> {
  const sub = await getPushSubscription();
  if (!sub) return;
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}

/** Các cột thêm ở migration 008, 009 — server chưa chạy thì bỏ qua. */
const COLUMNS_008 = ['work_shifts', 'days_off', 'notify_message', 'notify_alarm', 'auto_notify'] as const;
const COLUMNS_009 = ['places', 'quick_tasks'] as const;

/**
 * Đồng bộ cài đặt với server (Edge Function cũng đọc bảng này).
 *  - Máy này có thay đổi chưa đẩy → đẩy lên.
 *  - Không có → lấy cài đặt từ server về, để thiết bị mới dùng đúng giờ làm / ngày nghỉ đã đặt.
 * Theme và rung khi thao tác là tuỳ chọn riêng của từng máy nên không lấy về.
 */
export async function syncNotificationSettings(userId: string) {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh';

  if (!useSettings.getState().dirty) {
    const { data, error } = await supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle();
    if (error) throw error;
    if (useSettings.getState().dirty) return; // vừa bị sửa trong lúc tải
    if (data) {
      applyRemoteSettings(data);
      if (data.timezone !== timezone) await supabase.from('user_settings').update({ timezone }).eq('user_id', userId);
      return;
    }
  }

  const s = useSettings.getState();
  const row: Record<string, unknown> = {
    user_id: userId,
    notifications_enabled: s.notificationsEnabled,
    default_notify_before: s.defaultNotifyBefore,
    vibration_pattern: [...VIBRATION_PATTERNS[s.vibration]],
    notification_sound: s.sound,
    theme: s.theme,
    week_starts_on: s.weekStartsOn,
    timezone,
    work_shifts: s.workShifts,
    days_off: s.daysOff,
    notify_message: s.notifyMessage,
    notify_alarm: s.notifyAlarm,
    auto_notify: s.autoNotify,
    places: s.places,
    quick_tasks: s.quickTasks,
  };
  let { error } = await supabase.from('user_settings').upsert(row);
  // Server thiếu cột (chưa chạy 009 / 008): bỏ dần cột mới để vẫn lưu được phần còn lại
  let partial = false;
  for (const columns of [COLUMNS_009, COLUMNS_008]) {
    if (error?.code !== 'PGRST204') break;
    partial = true;
    for (const c of columns) delete row[c];
    ({ error } = await supabase.from('user_settings').upsert(row));
  }
  if (error) throw error;
  if (partial) return; // giữ dirty để lần sau đẩy nốt cột mới
  if (useSettings.getState() === s) useSettings.setState({ dirty: false });
}

function applyRemoteSettings(r: Record<string, unknown>) {
  const cur = useSettings.getState();
  const list = (v: unknown, d: string[]) => (Array.isArray(v) ? (v as string[]) : d);
  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  const vib = (Object.keys(VIBRATION_PATTERNS) as VibrationName[]).find((k) => JSON.stringify(VIBRATION_PATTERNS[k]) === JSON.stringify(r.vibration_pattern));
  const shifts = r.work_shifts as WorkShift[] | undefined;
  useSettings.setState({
    notificationsEnabled: bool(r.notifications_enabled, cur.notificationsEnabled),
    notifyMessage: bool(r.notify_message, cur.notifyMessage),
    notifyAlarm: bool(r.notify_alarm, cur.notifyAlarm),
    autoNotify: bool(r.auto_notify, cur.autoNotify),
    defaultNotifyBefore: typeof r.default_notify_before === 'number' ? r.default_notify_before : cur.defaultNotifyBefore,
    workShifts: Array.isArray(shifts) && shifts.length && !validateShifts(shifts) ? shifts : cur.workShifts,
    daysOff: Array.isArray(r.days_off) ? (r.days_off as number[]) : cur.daysOff,
    places: list(r.places, cur.places),
    quickTasks: list(r.quick_tasks, cur.quickTasks),
    sound: SOUNDS.find((x) => x === r.notification_sound) ?? cur.sound,
    vibration: vib ?? cur.vibration,
    weekStartsOn: r.week_starts_on === 0 || r.week_starts_on === 1 ? r.week_starts_on : cur.weekStartsOn,
  });
}
