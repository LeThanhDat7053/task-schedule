import { create } from 'zustand';

export type SyncStatus = 'idle' | 'syncing' | 'error' | 'offline';

interface SyncState {
  status: SyncStatus;
  lastSyncedAt: string | null;
  error: string | null;
  pendingCount: number;
}

export const useSyncStore = create<SyncState>()(() => ({
  status: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'idle',
  lastSyncedAt: localStorage.getItem('tsp-last-synced'),
  error: null,
  pendingCount: 0,
}));
