// Gesture hooks cho mobile: long-press, swipe ngang, pull-to-refresh
import { useCallback, useEffect, useRef, useState, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent } from 'react';

/** Nhấn giữ ~500ms. Huỷ nếu ngón tay di chuyển > 8px. */
export function useLongPress(onLongPress: () => void, ms = 500) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const triggered = useRef(false);

  const clear = useCallback(() => {
    clearTimeout(timer.current);
    origin.current = null;
  }, []);

  return {
    triggered,
    handlers: {
      onPointerDown: (e: RPointerEvent) => {
        triggered.current = false;
        origin.current = { x: e.clientX, y: e.clientY };
        timer.current = setTimeout(() => {
          triggered.current = true;
          onLongPress();
        }, ms);
      },
      onPointerMove: (e: RPointerEvent) => {
        if (!origin.current) return;
        if (Math.hypot(e.clientX - origin.current.x, e.clientY - origin.current.y) > 8) clear();
      },
      onPointerUp: clear,
      onPointerCancel: clear,
      onPointerLeave: clear,
      onContextMenu: (e: RMouseEvent) => e.preventDefault(),
    },
  };
}

/**
 * Swipe ngang trên 1 phần tử. Trả về offset hiện tại (px) để translate.
 * Vượt ngưỡng `threshold` khi thả tay → gọi onSwipeRight / onSwipeLeft.
 * Phần tử nên có `touch-action: pan-y` để vẫn cuộn dọc được.
 */
export function useSwipe({
  onSwipeLeft,
  onSwipeRight,
  threshold = 90,
}: {
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  threshold?: number;
}) {
  const [dx, setDx] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const start = useRef<{ x: number; y: number; locked: 'x' | 'y' | null } | null>(null);
  const moved = useRef(false);

  const onPointerDown = (e: RPointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    start.current = { x: e.clientX, y: e.clientY, locked: null };
    moved.current = false;
  };
  const onPointerMove = (e: RPointerEvent) => {
    const s = start.current;
    if (!s) return;
    const ddx = e.clientX - s.x;
    const ddy = e.clientY - s.y;
    if (!s.locked) {
      if (Math.abs(ddx) > 10 && Math.abs(ddx) > Math.abs(ddy) * 1.2) {
        s.locked = 'x';
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      } else if (Math.abs(ddy) > 10) s.locked = 'y';
    }
    if (s.locked === 'x') {
      moved.current = true;
      setSwiping(true);
      const allowed = (ddx > 0 && onSwipeRight) || (ddx < 0 && onSwipeLeft);
      setDx(allowed ? ddx : ddx * 0.15);
    }
  };
  const end = () => {
    if (start.current?.locked === 'x') {
      if (dx > threshold) onSwipeRight?.();
      else if (dx < -threshold) onSwipeLeft?.();
    }
    start.current = null;
    setSwiping(false);
    setDx(0);
  };

  return {
    dx,
    swiping,
    /** true nếu vừa vuốt → bỏ qua sự kiện click */
    movedRef: moved,
    handlers: { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end },
  };
}

/** Kéo xuống từ đầu trang để làm mới. */
export function usePullToRefresh(onRefresh: () => Promise<unknown>, threshold = 70) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startY = useRef<number | null>(null);
  const pullRef = useRef(0);

  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      if (window.scrollY <= 0 && !refreshing) startY.current = e.touches[0].clientY;
    };
    const onMove = (e: TouchEvent) => {
      if (startY.current === null) return;
      const d = e.touches[0].clientY - startY.current;
      if (d > 0 && window.scrollY <= 0) {
        pullRef.current = Math.min(120, d * 0.5);
        setPull(pullRef.current);
      } else {
        startY.current = null;
        pullRef.current = 0;
        setPull(0);
      }
    };
    const onEnd = async () => {
      if (startY.current === null) return;
      startY.current = null;
      if (pullRef.current >= threshold) {
        setRefreshing(true);
        setPull(threshold);
        try {
          await onRefresh();
        } finally {
          setRefreshing(false);
        }
      }
      pullRef.current = 0;
      setPull(0);
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
    };
  }, [onRefresh, refreshing, threshold]);

  return { pull, refreshing, threshold };
}
