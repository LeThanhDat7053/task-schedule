// Hàng đợi báo thức đang reo (AlarmOverlay hiển thị phần tử đầu tiên)
import { create } from 'zustand';
import type { TaskOccurrence } from '@/types';

export interface ActiveAlarm {
  id: string;
  title: string;
  lead: string;
  time: string;
  occ: TaskOccurrence | null; // null = báo thức thử
  onSnooze?: (minutes: number) => void;
}

interface AlarmState {
  queue: ActiveAlarm[];
  ring: (a: ActiveAlarm) => void;
  dismiss: (id: string) => void;
}

export const useAlarms = create<AlarmState>()((set, get) => ({
  queue: [],
  ring: (a) => set({ queue: [...get().queue.filter((x) => x.id !== a.id), a] }),
  dismiss: (id) => set({ queue: get().queue.filter((x) => x.id !== id) }),
}));
