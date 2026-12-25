// Dùng chung cho các view lịch: màu sự kiện + đồng hồ "bây giờ"
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { PRIORITY_META } from '@/lib/utils';
import { useCategories } from '@/hooks/useTasks';
import { useSettings } from '@/stores/settingsStore';
import { titleWithPlace } from '@/lib/presets';
import { toMinutes } from '@/lib/workTime';
import type { Task } from '@/types';
import { minutesOfDay } from './layout';

/** Màu sự kiện = màu danh mục, nếu không có thì theo mức ưu tiên. Dùng cùng class `ev-soft`. */
export function useEventStyle() {
  const categories = useCategories();
  const colors = useMemo(() => new Map(categories.map((c) => [c.id, c.color])), [categories]);
  return useCallback(
    (task: Task) => ({ '--ev': (task.category_id && colors.get(task.category_id)) || PRIORITY_META[task.priority].color }) as CSSProperties,
    [colors],
  );
}

/** Tên việc trên lịch, kèm cơ sở nếu có: "CS2 · Sự kiện". */
export function useEventTitle() {
  const places = useSettings((s) => s.places);
  return useCallback((task: Task) => titleWithPlace(task, places), [places]);
}

/** Ngày này có phải ngày nghỉ hằng tuần (theo Cài đặt) không? */
export function useIsDayOff() {
  const daysOff = useSettings((s) => s.daysOff);
  return useCallback((d: Date) => daysOff.includes(d.getDay()), [daysOff]);
}

/** Các khoảng [từ, đến] (phút) nằm ngoài giờ làm việc → tô nhạt trên lưới giờ. */
export function useOffHours(): [number, number][] {
  const shifts = useSettings((s) => s.workShifts);
  return useMemo(() => {
    const out: [number, number][] = [];
    let cursor = 0;
    for (const s of shifts) {
      if (toMinutes(s.start) > cursor) out.push([cursor, toMinutes(s.start)]);
      cursor = toMinutes(s.end);
    }
    if (cursor < 1440) out.push([cursor, 1440]);
    return out;
  }, [shifts]);
}

/** Số phút đã qua trong ngày, tự cập nhật mỗi phút. */
export function useNowMinutes() {
  const [min, setMin] = useState(() => minutesOfDay(new Date()));
  useEffect(() => {
    const t = setInterval(() => setMin(minutesOfDay(new Date())), 60_000);
    return () => clearInterval(t);
  }, []);
  return min;
}
