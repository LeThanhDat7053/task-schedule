import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SoundName, VibrationName } from '@/lib/feedback';
import { DEFAULT_PLACES, DEFAULT_QUICK_TASKS } from '@/lib/presets';
import { DEFAULT_SHIFTS, type WorkShift } from '@/lib/workTime';

export type ThemeMode = 'light' | 'dark' | 'system';

interface SettingsState {
  theme: ThemeMode;
  notificationsEnabled: boolean; // bật/tắt thông báo toàn cục
  notifyMessage: boolean; // nhắc dạng tin (hiện 1 lần)
  notifyAlarm: boolean; // nhắc dạng báo thức (reo liên tục tới khi tắt)
  autoNotify: boolean; // tự bật nhắc cho việc mới
  defaultNotifyBefore: number;
  workShifts: WorkShift[]; // giờ làm việc mặc định → dùng để nhắc việc không đặt giờ
  daysOff: number[]; // ngày nghỉ hằng tuần (0 = CN … 6 = T7)
  places: string[]; // cơ sở / nơi làm để bấm nhanh (lưu vào việc dưới dạng tag)
  quickTasks: string[]; // tên việc mẫu để bấm nhanh
  sound: SoundName;
  vibration: VibrationName;
  weekStartsOn: 0 | 1;
  hapticsEnabled: boolean;
  /** true = có thay đổi trên máy này chưa đẩy lên server */
  dirty: boolean;
  set: (patch: Partial<Omit<SettingsState, 'set' | 'dirty'>>) => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      theme: 'system',
      notificationsEnabled: true,
      notifyMessage: true,
      notifyAlarm: false,
      autoNotify: false,
      defaultNotifyBefore: 15,
      workShifts: DEFAULT_SHIFTS,
      daysOff: [0, 6],
      places: DEFAULT_PLACES,
      quickTasks: DEFAULT_QUICK_TASKS,
      sound: 'default',
      vibration: 'double',
      weekStartsOn: 1,
      hapticsEnabled: true,
      dirty: false,
      set: (patch) => set({ ...patch, dirty: true }),
    }),
    {
      name: 'tsp-settings',
      version: 1,
      // Bản cũ chưa có `dirty`: coi như chưa đẩy, để không bị giá trị trên server ghi đè
      migrate: (old) => ({ ...(old as SettingsState), dirty: true }),
    },
  ),
);
