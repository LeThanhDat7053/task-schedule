import { lazy, Suspense, useCallback, useEffect } from 'react';
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { LoaderCircle, RefreshCw } from 'lucide-react';
import { addDays, startOfDay } from 'date-fns';
import { usePullToRefresh } from '@/hooks/useGestures';
import { useOccurrences } from '@/hooks/useTasks';
import { scheduleLocalReminders, syncNotificationSettings } from '@/services/notifications';
import { syncNow } from '@/services/sync';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { useSettings } from '@/stores/settingsStore';
import { useUIStore } from '@/stores/uiStore';
import { TaskListSkeleton } from '@/components/ui/misc';
import { AlarmOverlay } from '@/components/AlarmOverlay';
import { BottomNav } from './BottomNav';
import { OfflineBanner } from './OfflineBanner';
import { UpdatePrompt } from './UpdatePrompt';

// Sheet tạo/sửa task khá nặng → lazy load (code splitting)
const TaskSheet = lazy(() => import('@/components/tasks/TaskSheet'));
const QuickCreateSheet = lazy(() => import('@/components/tasks/QuickCreateSheet'));
const QuickActionsSheet = lazy(() => import('@/components/tasks/QuickActionsSheet'));

export function AppLayout() {
  const refresh = useCallback(() => syncNow(), []);
  const { pull, refreshing, threshold } = usePullToRefresh(refresh);
  const sheetOpen = useUIStore((s) => s.sheet.open);
  const quickCreate = useUIStore((s) => s.sheet.quick);
  const quickActions = useUIStore((s) => s.quickActions);
  const wide = useLocation().pathname === '/calendar'; // lịch tận dụng màn hình rộng

  return (
    <div className="min-h-dvh bg-background">
      {/* Pull-to-refresh indicator */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center transition-transform"
        style={{ transform: `translateY(${pull - 40}px)`, opacity: pull > 5 || refreshing ? 1 : 0 }}
      >
        <div className="mt-2 flex size-9 items-center justify-center rounded-full border bg-card shadow-md">
          {refreshing ? (
            <LoaderCircle className="size-4 animate-spin text-primary" />
          ) : (
            <RefreshCw className="size-4 text-primary" style={{ transform: `rotate(${(pull / threshold) * 270}deg)` }} />
          )}
        </div>
      </div>

      <OfflineBanner />
      <main className={cn('mx-auto w-full max-w-2xl px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)]', wide && 'lg:max-w-6xl')}>
        <Suspense fallback={<div className="pt-20"><TaskListSkeleton /></div>}>
          <Outlet />
        </Suspense>
      </main>
      <BottomNav />

      <Suspense fallback={null}>
        {sheetOpen && (quickCreate ? <QuickCreateSheet /> : <TaskSheet />)}
        {quickActions && <QuickActionsSheet />}
      </Suspense>

      <UpdatePrompt />
      <SettingsSync />
      <ReminderScheduler />
      <AlarmOverlay />
      <DeepLinkHandler />
    </div>
  );
}

/** Đẩy cài đặt lên server mỗi khi thay đổi (đổi được ở nhiều nơi, không chỉ trang Cài đặt). */
function SettingsSync() {
  const { user } = useAuth();
  const s = useSettings();
  useEffect(() => {
    if (!user || !s.dirty || !navigator.onLine) return;
    const t = setTimeout(() => void syncNotificationSettings(user.id).catch(() => undefined), 800);
    return () => clearTimeout(t);
  }, [user, s]);
  return null;
}

/** Đặt lịch nhắc cục bộ cho 24h tới, tự cập nhật khi dữ liệu thay đổi. */
function ReminderScheduler() {
  const enabled = useSettings((s) => s.notificationsEnabled && (s.notifyMessage || s.notifyAlarm));
  const shifts = useSettings((s) => s.workShifts);
  const today = startOfDay(new Date());
  const { occurrences } = useOccurrences(addDays(today, -1), addDays(today, 2));
  useEffect(() => {
    scheduleLocalReminders(enabled ? occurrences : []);
  }, [occurrences, enabled, shifts]);
  // Lên lịch lại mỗi 30 phút (cửa sổ 24h trượt theo thời gian)
  useEffect(() => {
    const t = setInterval(() => scheduleLocalReminders(enabled ? occurrences : []), 30 * 60_000);
    return () => clearInterval(t);
  }, [occurrences, enabled]);
  return null;
}

/** Xử lý deep link: shortcut "?new=1", thông báo "?task=ID&date=...", "?focus=1" */
function DeepLinkHandler() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { openNewTask, openEditTask, setSelectedDate, setFocusMode } = useUIStore.getState();

  useEffect(() => {
    const isNew = params.get('new');
    const task = params.get('task');
    const date = params.get('date');
    const focus = params.get('focus');
    if (!isNew && !task && !focus) return;
    if (isNew) openNewTask();
    if (date) setSelectedDate(date);
    if (task) openEditTask(task, date);
    if (focus) setFocusMode(true);
    navigate(location.pathname, { replace: true });
  }, [params, navigate, location.pathname, openNewTask, openEditTask, setSelectedDate, setFocusMode]);

  // Nhận yêu cầu mở task từ Service Worker (khi bấm thông báo lúc app đang mở)
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === 'OPEN_URL' && typeof e.data.url === 'string') navigate(e.data.url);
    };
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg);
  }, [navigate]);

  return null;
}
