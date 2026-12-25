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
import { playSound, vibrate, VIBRATION_PATTERNS } from '@/lib/feedback';
import { supabase } from '@/lib/supabase';
import { useSettings } from '@/stores/settingsStore';
import type { TaskOccurrence } from '@/types';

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

export function occurrenceTag(occ: TaskOccurrence) {
  return `${occ.task.id}:${occ.start?.toISOString() ?? occ.date}`;
}

/** Hiển thị thông báo qua Service Worker (hoạt động cả trên Android Chrome). */
export async function showNotification(title: string, options: NotificationOptions & { vibrate?: number[] } = {}) {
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
  if (document.visibilityState === 'visible') {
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
 * Lên lịch nhắc cho các occurrence trong 24h tới. Gọi lại mỗi khi dữ liệu đổi
 * (hàm tự huỷ timer cũ). Trả về số lời nhắc đã đặt.
 */
export function scheduleLocalReminders(occurrences: TaskOccurrence[]): number {
  timers.forEach((t) => clearTimeout(t));
  timers.clear();
  if (!useSettings.getState().notificationsEnabled || getPermission() !== 'granted') return 0;

  const now = Date.now();
  const horizon = addHours(now, 24).getTime();

  for (const occ of occurrences) {
    const { task, start } = occ;
    if (!task.notify_enabled || occ.done || !start || task.deleted_at) continue;
    const fireAt = start.getTime() - task.notify_before * 60_000;
    const tag = occurrenceTag(occ);
    if (fireAt <= now || fireAt > horizon || fired.has(tag)) continue;

    timers.set(
      tag,
      setTimeout(() => {
        fired.add(tag);
        void showNotification(task.title, {
          body: `${describeLead(task.notify_before)} • ${format(start, 'HH:mm')}${task.description ? ` — ${task.description.slice(0, 80)}` : ''}`,
          tag,
          requireInteraction: task.priority === 'high',
          data: { url: `/?task=${task.id}&date=${occ.date}`, taskId: task.id },
        });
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

/** Đồng bộ cài đặt thông báo lên server để Edge Function biết (timezone, bật/tắt, rung). */
export async function syncNotificationSettings(userId: string) {
  const s = useSettings.getState();
  await supabase.from('user_settings').upsert({
    user_id: userId,
    notifications_enabled: s.notificationsEnabled,
    default_notify_before: s.defaultNotifyBefore,
    vibration_pattern: [...VIBRATION_PATTERNS[s.vibration]],
    notification_sound: s.sound,
    theme: s.theme,
    week_starts_on: s.weekStartsOn,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh',
  });
}
