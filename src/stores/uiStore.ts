import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { addDays, format, parseISO } from 'date-fns';
import type { Task, TaskFilters } from '@/types';

export type CalendarView = 'day' | 'week' | 'month';

const todayKey = () => format(new Date(), 'yyyy-MM-dd');
const EMPTY_FILTERS: TaskFilters = { statuses: [], priorities: [], tags: [], categoryId: null };

interface SheetState {
  open: boolean;
  quick: boolean; // true = bảng "Thêm nhanh", false = form đầy đủ
  taskId: string | null; // null = tạo mới
  occurrenceDate: string | null;
  draft: Partial<Task> | null; // giá trị điền sẵn khi tạo mới
}

interface UIState {
  selectedDate: string; // YYYY-MM-DD
  calendarView: CalendarView;
  focusMode: boolean;
  filters: TaskFilters;
  sheet: SheetState;
  quickActions: { taskId: string; date: string } | null;

  setSelectedDate: (d: string) => void;
  shiftDate: (days: number) => void;
  goToday: () => void;
  setCalendarView: (v: CalendarView) => void;
  setFocusMode: (v: boolean) => void;
  setFilters: (f: Partial<TaskFilters>) => void;
  resetFilters: () => void;
  openNewTask: (draft?: Partial<Task>) => void;
  openFullNewTask: (draft: Partial<Task>) => void;
  openEditTask: (taskId: string, occurrenceDate?: string | null) => void;
  closeSheet: () => void;
  openQuickActions: (taskId: string, date: string) => void;
  closeQuickActions: () => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set, get) => ({
      selectedDate: todayKey(),
      calendarView: 'week',
      focusMode: false,
      filters: EMPTY_FILTERS,
      sheet: { open: false, quick: false, taskId: null, occurrenceDate: null, draft: null },
      quickActions: null,

      setSelectedDate: (d) => set({ selectedDate: d }),
      shiftDate: (days) => set({ selectedDate: format(addDays(parseISO(get().selectedDate), days), 'yyyy-MM-dd') }),
      goToday: () => set({ selectedDate: todayKey() }),
      setCalendarView: (v) => set({ calendarView: v }),
      setFocusMode: (v) => set({ focusMode: v }),
      setFilters: (f) => set({ filters: { ...get().filters, ...f } }),
      resetFilters: () => set({ filters: EMPTY_FILTERS }),
      openNewTask: (draft) => set({ sheet: { open: true, quick: true, taskId: null, occurrenceDate: null, draft: draft ?? null } }),
      openFullNewTask: (draft) => set({ sheet: { open: true, quick: false, taskId: null, occurrenceDate: null, draft } }),
      openEditTask: (taskId, occurrenceDate = null) =>
        set({ sheet: { open: true, quick: false, taskId, occurrenceDate, draft: null }, quickActions: null }),
      closeSheet: () => set({ sheet: { ...get().sheet, open: false } }),
      openQuickActions: (taskId, date) => set({ quickActions: { taskId, date } }),
      closeQuickActions: () => set({ quickActions: null }),
    }),
    {
      name: 'tsp-ui',
      // Chỉ lưu tuỳ chọn hiển thị, không lưu ngày đang chọn / sheet
      partialize: (s) => ({ calendarView: s.calendarView, focusMode: s.focusMode, filters: s.filters }),
    },
  ),
);
