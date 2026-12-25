import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SoundName, VibrationName } from '@/lib/feedback';

export type ThemeMode = 'light' | 'dark' | 'system';

interface SettingsState {
  theme: ThemeMode;
  notificationsEnabled: boolean; // bật/tắt thông báo toàn cục
  defaultNotifyBefore: number;
  sound: SoundName;
  vibration: VibrationName;
  weekStartsOn: 0 | 1;
  hapticsEnabled: boolean;
  set: (patch: Partial<Omit<SettingsState, 'set'>>) => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      theme: 'system',
      notificationsEnabled: true,
      defaultNotifyBefore: 15,
      sound: 'default',
      vibration: 'double',
      weekStartsOn: 1,
      hapticsEnabled: true,
      set: (patch) => set(patch),
    }),
    { name: 'tsp-settings' },
  ),
);
