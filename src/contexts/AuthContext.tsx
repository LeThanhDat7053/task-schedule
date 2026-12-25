import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { clearLocalData, getMeta, setMeta } from '@/lib/db';
import { supabase } from '@/lib/supabase';
import { setCurrentUserId } from '@/services/session';
import { startSyncEngine } from '@/services/sync';
import { syncNotificationSettings } from '@/services/notifications';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
  /** true sau khi nhấn link "Quên mật khẩu" trong email */
  passwordRecovery: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [passwordRecovery, setPasswordRecovery] = useState(false);

  useEffect(() => {
    // getSession đọc từ localStorage → chạy được cả khi offline
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
      if (event === 'SIGNED_OUT') void clearLocalData();
      setSession(s);
      setLoading(false);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;

  // Khởi động sync engine theo user; xoá dữ liệu local nếu đổi tài khoản
  useEffect(() => {
    setCurrentUserId(userId);
    if (!userId) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    (async () => {
      const owner = await getMeta<string>('ownerId');
      if (owner && owner !== userId) await clearLocalData();
      await setMeta('ownerId', userId);
      if (cancelled) return;
      stop = startSyncEngine(userId);
      if (navigator.onLine) void syncNotificationSettings(userId).catch(() => undefined);
    })();
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [userId]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      passwordRecovery,
      signOut: async () => {
        await supabase.auth.signOut({ scope: 'local' });
        await clearLocalData();
        setPasswordRecovery(false);
      },
    }),
    [session, loading, passwordRecovery],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
