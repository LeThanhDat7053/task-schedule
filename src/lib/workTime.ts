// =============================================================================
// Giờ làm việc mặc định — việc KHÔNG đặt giờ sẽ được nhắc theo giờ này.
// Logic PHẢI khớp với supabase/functions/send-due-notifications/index.ts.
// =============================================================================
import type { TaskOccurrence } from '@/types';

/** 1 ca làm việc, giờ dạng "HH:mm" */
export interface WorkShift {
  start: string;
  end: string;
}

export const DEFAULT_SHIFTS: WorkShift[] = [
  { start: '07:30', end: '11:30' },
  { start: '13:30', end: '17:30' },
];

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Lỗi của bộ giờ làm việc, hoặc null nếu hợp lệ. */
export function validateShifts(shifts: WorkShift[]): string | null {
  let prevEnd = -1;
  for (const s of shifts) {
    if (!/^\d{2}:\d{2}$/.test(s.start) || !/^\d{2}:\d{2}$/.test(s.end)) return 'Vui lòng nhập đủ giờ';
    if (toMinutes(s.end) <= toMinutes(s.start)) return 'Giờ kết thúc phải sau giờ bắt đầu';
    if (toMinutes(s.start) < prevEnd) return 'Buổi chiều phải bắt đầu sau khi buổi sáng kết thúc';
    prevEnd = toMinutes(s.end);
  }
  return null;
}

/**
 * Thời điểm "bắt đầu" dùng để tính giờ nhắc.
 *  - Việc có giờ: chính là giờ của việc.
 *  - Việc không đặt giờ: đầu ca sáng; nếu việc được tạo khi giờ nhắc ca sáng đã qua
 *    thì dùng đầu ca chiều. Trả về null nếu cả hai đều đã qua lúc tạo.
 */
export function reminderStart(occ: TaskOccurrence, shifts: WorkShift[]): Date | null {
  const { task, start } = occ;
  if (!start || !task.all_day) return start;
  const created = new Date(task.created_at).getTime();
  for (const s of shifts.length ? shifts : DEFAULT_SHIFTS) {
    const at = new Date(start);
    at.setHours(0, toMinutes(s.start), 0, 0);
    if (at.getTime() - task.notify_before * 60_000 > created) return at;
  }
  return null;
}
