import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { Priority, TaskStatus } from '@/types';

/** shadcn helper: gộp className, xử lý xung đột Tailwind */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const PRIORITY_META: Record<Priority, { label: string; dot: string; chip: string; bar: string }> = {
  low: {
    label: 'Thấp',
    dot: 'bg-emerald-500',
    chip: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    bar: 'border-l-emerald-500',
  },
  medium: {
    label: 'Trung bình',
    dot: 'bg-amber-500',
    chip: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
    bar: 'border-l-amber-500',
  },
  high: {
    label: 'Cao',
    dot: 'bg-rose-500',
    chip: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
    bar: 'border-l-rose-500',
  },
};

export const STATUS_META: Record<TaskStatus, { label: string; chip: string }> = {
  todo: { label: 'Chưa làm', chip: 'bg-muted text-muted-foreground' },
  in_progress: { label: 'Đang làm', chip: 'bg-sky-500/10 text-sky-700 dark:text-sky-300' },
  done: { label: 'Hoàn thành', chip: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' },
};

export const NOTIFY_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'Đúng giờ' },
  { value: 5, label: '5 phút trước' },
  { value: 10, label: '10 phút trước' },
  { value: 15, label: '15 phút trước' },
  { value: 30, label: '30 phút trước' },
  { value: 60, label: '1 giờ trước' },
  { value: 120, label: '2 giờ trước' },
  { value: 1440, label: '1 ngày trước' },
];

export const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

export function formatBytes(n: number | null | undefined) {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function uuid() {
  return crypto.randomUUID();
}

export function nowIso() {
  return new Date().toISOString();
}
