import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { useApplyTheme } from '@/hooks/useSystem';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useSettings } from '@/stores/settingsStore';
import { AppLayout } from '@/components/layout/AppLayout';
import { TaskListSkeleton } from '@/components/ui/misc';

// Code splitting theo route
const TodayPage = lazy(() => import('@/pages/TodayPage'));
const CalendarPage = lazy(() => import('@/pages/CalendarPage'));
const SearchPage = lazy(() => import('@/pages/SearchPage'));
const StatsPage = lazy(() => import('@/pages/StatsPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));
const LoginPage = lazy(() => import('@/pages/auth/LoginPage'));
const RegisterPage = lazy(() => import('@/pages/auth/RegisterPage'));
const ResetPasswordPage = lazy(() => import('@/pages/auth/ResetPasswordPage'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, err) => count < 2 && navigator.onLine && !/permission|42501/i.test(String((err as Error)?.message)),
      networkMode: 'offlineFirst',
      refetchOnWindowFocus: false,
    },
    mutations: { networkMode: 'online' },
  },
});

function FullScreenLoader() {
  return (
    <div className="mx-auto max-w-2xl px-4 pt-20">
      <TaskListSkeleton />
    </div>
  );
}

/** Bảo vệ route: chưa đăng nhập → chuyển tới /login (nhớ trang đang mở) */
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { session, loading, passwordRecovery } = useAuth();
  const location = useLocation();
  if (loading) return <FullScreenLoader />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (passwordRecovery && location.pathname !== '/reset-password') return <Navigate to="/reset-password" replace />;
  return <>{children}</>;
}

function ConfigMissing() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold">Chưa cấu hình Supabase</h1>
      <p className="text-sm text-muted-foreground">
        Tạo file <code className="rounded bg-muted px-1">.env.local</code> từ <code className="rounded bg-muted px-1">.env.example</code> và điền{' '}
        <code className="rounded bg-muted px-1">VITE_SUPABASE_URL</code>, <code className="rounded bg-muted px-1">VITE_SUPABASE_ANON_KEY</code>, rồi khởi động lại{' '}
        <code className="rounded bg-muted px-1">npm run dev</code>. Trên Netlify: Site settings → Environment variables.
      </p>
    </div>
  );
}

export default function App() {
  useApplyTheme();
  const theme = useSettings((s) => s.theme);

  // Ẩn splash screen tĩnh trong index.html khi React đã mount
  useEffect(() => {
    const el = document.getElementById('splash');
    if (el) {
      el.style.transition = 'opacity .3s';
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 300);
    }
  }, []);

  if (!isSupabaseConfigured) return <ConfigMissing />;

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<FullScreenLoader />}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<TodayPage />} />
                <Route path="/calendar" element={<CalendarPage />} />
                <Route path="/search" element={<SearchPage />} />
                <Route path="/stats" element={<StatsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
        <Toaster
          position="top-center"
          richColors
          closeButton
          theme={theme}
          toastOptions={{ style: { marginTop: 'env(safe-area-inset-top)' } }}
        />
      </AuthProvider>
    </QueryClientProvider>
  );
}
