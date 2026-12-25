// Danh sách bấm nhanh do người dùng tự sửa: cơ sở / nơi làm (lưu thành tag) và việc mẫu
import type { Task } from '@/types';

export const DEFAULT_PLACES = ['CS1', 'CS2', 'CS3'];
export const DEFAULT_QUICK_TASKS = ['Sự kiện', 'Kiểm tra cơ sở vật chất', 'Sửa chữa', 'Bảo trì thiết bị', 'Nhận hàng', 'Họp'];
export const MAX_PRESETS = 30;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Thêm 1 mục (bỏ khoảng trắng thừa, dấu # đầu; không thêm trùng). */
export function addPreset(list: string[], value: string, maxLength: number): string[] {
  const v = value.trim().replace(/^#/, '').replace(/\s+/g, ' ').slice(0, maxLength).trim();
  if (!v || list.length >= MAX_PRESETS || list.some((x) => same(x, v))) return list;
  return [...list, v];
}

/** Tag thường viết thường; trùng tên cơ sở thì giữ đúng cách viết đã đặt (cs1 → CS1). */
export function canonicalTag(tag: string, places: string[]): string {
  return places.find((p) => same(p, tag)) ?? tag.toLowerCase();
}

export function placesOf(task: Pick<Task, 'tags'>, places: string[]): string[] {
  return places.filter((p) => task.tags.some((t) => same(t, p)));
}

/** Tên việc kèm nơi làm, ví dụ "CS2 · Sự kiện" — dùng trên lịch và lời nhắc. */
export function titleWithPlace(task: Pick<Task, 'tags' | 'title'>, places: string[]): string {
  const at = placesOf(task, places);
  return at.length ? `${at.join(', ')} · ${task.title}` : task.title;
}
